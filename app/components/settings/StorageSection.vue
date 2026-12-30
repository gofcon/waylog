<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.storage.title')"
      :tooltip="$t('settings.storage.description')"
      icon="i-lucide-hard-drive"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <UBadge
          v-if="state?.configured"
          :color="state.secretUnreadable || state.lastError || !state.hasSecret ? 'warning' : 'success'"
          variant="subtle"
          size="sm"
        >
          {{ state.secretUnreadable || state.lastError || !state.hasSecret ? $t('settings.storage.status.needsAttention') : $t('settings.storage.status.connected', { bucket: state.bucket }) }}
        </UBadge>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <GLoading v-if="pending && !state" variant="block" />

    <template v-else>
      <UAlert
        v-if="state?.secretUnreadable"
        color="warning"
        variant="subtle"
        icon="i-lucide-key-round"
        :description="$t('settings.storage.secretUnreadable')"
      />
      <UAlert
        v-else-if="state?.configured && !state.hasSecret"
        color="warning"
        variant="subtle"
        icon="i-lucide-key-round"
        :description="$t('settings.storage.keyMissing')"
      />

      <!-- 예전에 받은 읽기 전용 키: 일기 · 사진을 저장소에 쓸 수 없음 -->
      <UAlert
        v-else-if="state?.readOnly"
        color="warning"
        variant="subtle"
        icon="i-lucide-lock"
        :title="$t('settings.storage.readOnlyTitle')"
        :description="$t('settings.storage.readOnlyDesc')"
      />

      <!-- ── 1. 저장소 연결 (R2 / S3) ─────── -->
      <GBlockSection
        variant="card"
        as="h3"
        :title="$t('settings.storage.gtrace.title')"
        :tooltip="$t('settings.storage.gtrace.tooltip')"
        icon="i-lucide-smartphone"
        icon-class="text-primary"
        :ui="{ body: 'flex flex-col gap-3 text-xs' }"
      >
        <p class="text-muted">
          {{ $t('settings.storage.gtrace.steps') }}
        </p>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <UFormField :label="$t('settings.storage.connection.endpointLabel')" required size="xs">
            <UInput
              v-model="storageForm.endpoint"
              placeholder="https://<account-id>.r2.cloudflarestorage.com"
              autocomplete="off"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.connection.bucketLabel')" required size="xs">
            <UInput
              v-model="storageForm.bucket"
              placeholder="my-bucket"
              autocomplete="off"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.connection.accessKeyIdLabel')" required size="xs">
            <UInput
              v-model="storageForm.accessKeyId"
              autocomplete="off"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.connection.secretAccessKeyLabel')" size="xs">
            <UInput
              v-model="storageForm.secretAccessKey"
              type="password"
              :placeholder="state?.hasSecret ? $t('settings.storage.connection.secretSavedPlaceholder') : ''"
              autocomplete="new-password"
              size="sm"
              class="w-full"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.folders.root.label')" size="xs">
            <UInput
              v-model="storageForm.rootFolder"
              placeholder="gtrace/"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.connection.regionLabel')" size="xs">
            <UInput
              v-model="storageForm.region"
              placeholder="auto"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
        </div>

        <template #footer>
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              size="xs"
              color="primary"
              icon="i-lucide-save"
              :loading="isSavingStorage"
              :disabled="!storageForm.endpoint.trim() || !storageForm.bucket.trim() || !storageForm.accessKeyId.trim()"
              @click="saveStorage"
            >
              {{ $t('settings.storage.gtrace.saveButton') }}
            </UButton>
            <UButton
              v-if="state?.configured"
              size="xs"
              color="primary"
              variant="soft"
              icon="i-lucide-folder-sync"
              :disabled="!isAndroidDevice"
              :title="isAndroidDevice ? $t('sync.gtraceAppTooltip') : $t('sync.gtraceAppAndroidOnlyTooltip')"
              @click="triggerGtraceAppSync()"
            >
              {{ $t('sync.gtraceAppSync') }}
            </UButton>
            <UButton
              v-if="state?.configured"
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-unplug"
              :loading="isRemoving"
              @click="remove"
            >
              {{ $t('settings.storage.removeButton') }}
            </UButton>
          </div>
        </template>
      </GBlockSection>

      <!-- ── 2. 폴더 매핑 ──────────────── -->
      <GBlockSection
        v-if="state?.configured"
        variant="card"
        as="h3"
        :title="$t('settings.storage.mapping.title')"
        :tooltip="$t('settings.storage.mapping.tooltip')"
        icon="i-lucide-folder-cog"
        icon-class="text-primary"
        :ui="{ body: 'flex flex-col gap-3 text-xs' }"
      >
        <!-- 역할별 경로 직접 편집 (줄바꿈으로 여러 폴더 지정 가능) -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <UFormField
            v-for="role in FOLDER_ROLE_OPTIONS"
            :key="role.kind"
            :label="$t(`settings.storage.folders.${role.kind}.label`)"
            :help="$t(`settings.storage.folders.${role.kind}.help`)"
            size="xs"
          >
            <UTextarea
              v-model="folderForm[role.field]"
              :rows="2"
              :placeholder="$t(`settings.storage.folders.${role.kind}.placeholder`)"
              size="xs"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField
            :label="$t('settings.storage.folders.drafts.label')"
            :help="$t('settings.storage.folders.drafts.help')"
            size="xs"
          >
            <UInput
              v-model="folderForm.draftsFolder"
              :placeholder="$t('settings.storage.folders.drafts.placeholder')"
              size="xs"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
        </div>

        <template #footer>
          <p class="flex-1 min-w-0 text-[11px] text-muted">
            {{ $t('settings.storage.mapping.rootHint', { root: state.rootFolder || '/' }) }}
          </p>
          <UButton
            size="xs"
            color="primary"
            icon="i-lucide-save"
            :loading="isSavingFolders"
            :disabled="!isFolderDirty"
            @click="saveFolders"
          >
            {{ $t('settings.storage.mapping.saveButton') }}
          </UButton>
        </template>
      </GBlockSection>

      <!-- ── 3. 일기 md 저장 ─────────────────────────── -->
      <GBlockSection
        v-if="state"
        variant="card"
        as="h3"
        :title="$t('settings.storage.journals.title')"
        :tooltip="$t('settings.storage.journals.tooltip')"
        icon="i-lucide-notebook-pen"
        icon-class="text-primary"
        divided
        :ui="{ body: 'text-xs' }"
      >
        <GBlockSettingRow
          v-if="state.configured"
          :label="$t('settings.storage.journals.uploadAllLabel')"
          :description="$t('settings.storage.journals.path', { path: state.paths.journals })"
          icon="i-lucide-folder-up"
          :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted break-all' }"
        >
          <UButton
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-upload"
            :loading="isUploadingJournals"
            :disabled="!canUpload"
            @click="uploadAllJournals"
          >
            {{ $t('settings.storage.journals.uploadAllButton') }}
          </UButton>
        </GBlockSettingRow>
        <GBlockSettingRow
          :label="$t('settings.export.zipLabel')"
          :description="$t('settings.export.zipDesc')"
          icon="i-lucide-archive"
          :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
        >
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-download"
            :loading="isExporting"
            @click="exportMarkdownAll"
          >
            {{ $t('settings.export.downloadButton') }}
          </UButton>
        </GBlockSettingRow>
      </GBlockSection>

      <!-- ── 4. 앱과 장소 맞추기 ─────────────────────── -->
      <SettingsStoragePlaceSync v-if="state?.configured && state.hasSecret" :key="`${state.bucket}/${state.rootFolder}`" />

      <!-- ── 5. 조회 결과 ───────────────────────────── -->
      <SettingsStorageCheckResult
        v-if="state?.configured"
        :result="checkResult"
        :checking="isChecking"
        :disabled="!state.hasSecret"
        :last-checked-at="state.lastCheckedAt"
        @check="check()"
      />
    </template>
  </UContainer>
</template>

<script setup lang="ts">
import type { UserStorageCheckResult, UserStorageState } from '#shared/types/domain'
import { DEFAULT_STORAGE_FOLDERS, type StorageFolderKind } from '#shared/utils/storageFolders'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const { triggerGtraceAppSync, isAndroidDevice } = useActivitySync()

const { state, pending, refresh, canUpload } = useUserStorage()

const storageForm = reactive({
  endpoint: '',
  bucket: '',
  region: 'auto',
  accessKeyId: '',
  secretAccessKey: '',
  rootFolder: DEFAULT_STORAGE_FOLDERS.root as string
})
const storageFormInitialized = ref(false)
const isSavingStorage = ref(false)
let stateMutationSeq = 0

const syncStorageForm = (s: UserStorageState) => {
  storageForm.endpoint = s.endpoint || ''
  storageForm.bucket = s.bucket || ''
  storageForm.region = s.region || 'auto'
  storageForm.accessKeyId = s.accessKeyId || ''
  storageForm.secretAccessKey = ''
  storageForm.rootFolder = s.rootFolder
  storageFormInitialized.value = true
}

watch(state, (s) => {
  if (s && !storageFormInitialized.value) {
    syncStorageForm(s)
    if (!s.configured) storageFormInitialized.value = false
  }
}, { immediate: true })

const saveStorage = async () => {
  if (isSavingStorage.value) return
  isSavingStorage.value = true
  let saved = false
  try {
    const isNew = !state.value?.configured
    const updated = await $fetch<UserStorageState>('/api/user/storage', {
      method: 'PUT',
      body: {
        endpoint: storageForm.endpoint.trim(),
        bucket: storageForm.bucket.trim(),
        region: storageForm.region.trim() || 'auto',
        accessKeyId: storageForm.accessKeyId.trim(),
        secretAccessKey: storageForm.secretAccessKey.trim() || undefined,
        rootFolder: storageForm.rootFolder.trim(),
        ...(isNew
          ? {
              trackFolder: DEFAULT_STORAGE_FOLDERS.track,
              timelineFolder: DEFAULT_STORAGE_FOLDERS.timeline,
              photosFolder: DEFAULT_STORAGE_FOLDERS.photos,
              memosFolder: DEFAULT_STORAGE_FOLDERS.memos,
              draftsFolder: DEFAULT_STORAGE_FOLDERS.drafts
            }
          : {
              trackFolder: folderForm.trackFolder,
              timelineFolder: folderForm.timelineFolder,
              photosFolder: folderForm.photosFolder,
              memosFolder: folderForm.memosFolder,
              draftsFolder: folderForm.draftsFolder
            })
      }
    })
    stateMutationSeq += 1
    state.value = updated
    syncStorageForm(updated)
    syncFolderForm(updated)
    saved = true
    notify.success(t('settings.storage.toast.saved'))
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.saveFailed'))
  } finally {
    isSavingStorage.value = false
  }
  if (saved && state.value?.hasSecret) {
    void check({ quiet: true })
  }
}

// ── 명시적 폴더 매핑 (GPS 트랙 · 타임라인 · 사진 · 메모)
const FOLDER_ROLE_OPTIONS = [
  { kind: 'track' as StorageFolderKind, field: 'trackFolder' as const },
  { kind: 'timeline' as StorageFolderKind, field: 'timelineFolder' as const },
  { kind: 'photos' as StorageFolderKind, field: 'photosFolder' as const },
  { kind: 'memos' as StorageFolderKind, field: 'memosFolder' as const }
]

const folderForm = reactive({
  trackFolder: '',
  timelineFolder: '',
  photosFolder: '',
  memosFolder: '',
  draftsFolder: ''
})

const folderFormInitialized = ref(false)

const syncFolderForm = (s: UserStorageState | null | undefined) => {
  if (!s) return
  folderForm.trackFolder = s.trackFolder || ''
  folderForm.timelineFolder = s.timelineFolder || ''
  folderForm.photosFolder = s.photosFolder || ''
  folderForm.memosFolder = s.memosFolder || ''
  folderForm.draftsFolder = s.draftsFolder || ''
  folderFormInitialized.value = true
}

const isFolderDirty = computed(() => {
  const s = state.value
  if (!s) return false
  return folderForm.trackFolder.trim() !== (s.trackFolder || '').trim()
    || folderForm.timelineFolder.trim() !== (s.timelineFolder || '').trim()
    || folderForm.photosFolder.trim() !== (s.photosFolder || '').trim()
    || folderForm.memosFolder.trim() !== (s.memosFolder || '').trim()
    || folderForm.draftsFolder.trim() !== (s.draftsFolder || '').trim()
})

// 최초 로드 시에만 폼을 채움 (check() 의 백그라운드 refresh 가 수정 중인 입력을 덮어쓰지 않도록 보호)
watch(state, (s) => {
  if (!s) return
  if (!folderFormInitialized.value) {
    syncFolderForm(s)
  }
}, { immediate: true })

const isSavingFolders = ref(false)
const saveFolders = async () => {
  if (isSavingFolders.value) return
  isSavingFolders.value = true
  let saved = false
  try {
    const updated = await $fetch<UserStorageState>('/api/user/storage/folders', {
      method: 'PUT',
      body: {
        trackFolder: folderForm.trackFolder,
        timelineFolder: folderForm.timelineFolder,
        photosFolder: folderForm.photosFolder,
        memosFolder: folderForm.memosFolder,
        draftsFolder: folderForm.draftsFolder
      }
    })
    stateMutationSeq += 1
    state.value = updated
    syncFolderForm(updated)
    saved = true
    notify.success(t('settings.storage.mapping.toastSaved'))
  } catch (err) {
    notify.fromError(err, t('settings.storage.mapping.toastSaveFailed'))
  } finally {
    isSavingFolders.value = false
  }
  if (saved && state.value?.hasSecret) {
    void check({ quiet: true })
  }
}

const { isExporting, exportMarkdownAll } = useMarkdownExport()

// ── 지금까지 쓴 일기를 저장소에 md 로 올리기
const isUploadingJournals = ref(false)
const uploadAllJournals = async () => {
  isUploadingJournals.value = true
  try {
    const res = await $fetch<{ savedCount: number, failedCount: number }>('/api/journal/export-storage', { method: 'POST' })
    if (res.failedCount) notify.warning(t('settings.storage.journals.toastPartial', { saved: res.savedCount, failed: res.failedCount }))
    else notify.success(t('settings.storage.journals.toastDone', { count: res.savedCount }))
  } catch (err) {
    notify.fromError(err, t('settings.storage.journals.toastFailed'))
  } finally {
    isUploadingJournals.value = false
  }
}

// ── 조회 · 해제
const checkResult = ref<UserStorageCheckResult | null>(null)
const isChecking = ref(false)
const isRemoving = ref(false)

/** quiet: 화면을 열 때 · 연결 직후 자동 조회 (성공 알림 없음) */
const check = async (options: { quiet?: boolean } = {}) => {
  const seq = stateMutationSeq
  isChecking.value = true
  try {
    const result = await $fetch<UserStorageCheckResult>('/api/user/storage/check', { method: 'POST' })
    if (seq !== stateMutationSeq) return
    checkResult.value = result
    if (!result.ok) notify.warning(t('settings.storage.toast.checkFailed'))
    else if (!options.quiet) notify.success(t('settings.storage.toast.checkOk'))
    await refresh()
  } catch (err) {
    if (seq === stateMutationSeq && !options.quiet) notify.fromError(err, t('settings.storage.toast.checkFailed'))
  } finally {
    if (seq === stateMutationSeq) isChecking.value = false
  }
}

// 화면을 열면 한 번 조회해 폴더별 파일 수 · 최근 파일을 보여 줌
const stopAutoCheck = watch(state, (s) => {
  if (!s) return
  queueMicrotask(() => stopAutoCheck())
  if (s.configured && s.hasSecret && !checkResult.value) void check({ quiet: true })
}, { immediate: true })

const remove = async () => {
  const ok = await confirm({
    title: t('settings.storage.removeConfirm.title'),
    description: t('settings.storage.removeConfirm.description'),
    confirmLabel: t('settings.storage.removeButton'),
    destructive: true
  })
  if (!ok) return
  isRemoving.value = true
  try {
    state.value = await $fetch<UserStorageState>('/api/user/storage', { method: 'DELETE' })
    checkResult.value = null
    notify.success(t('settings.storage.toast.removed'))
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.removeFailed'))
  } finally {
    isRemoving.value = false
  }
}
</script>
