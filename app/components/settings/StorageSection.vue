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
          :color="state.secretUnreadable || state.lastError ? 'warning' : 'success'"
          variant="subtle"
          size="sm"
        >
          {{ state.secretUnreadable || state.lastError ? $t('settings.storage.status.needsAttention') : $t('settings.storage.status.connected', { bucket: state.bucket }) }}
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
        :description="$t('settings.storage.gsync.keyMissing')"
      />

      <!-- 0. gsync 연결 코드로 등록 (저장소 정보 · 읽기 전용 키 · 알림을 한 번에) -->
      <GBlockSection
        variant="card"
        as="h3"
        :title="$t('settings.storage.gsync.title')"
        :tooltip="$t('settings.storage.gsync.tooltip')"
        icon="i-lucide-link"
        icon-class="text-primary"
        :ui="{ body: 'grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto] items-end gap-3 text-xs' }"
      >
        <template #actions>
          <div class="flex items-center gap-1.5 flex-wrap justify-end">
            <UBadge
              v-if="state?.gsync"
              color="success"
              variant="subtle"
              size="sm"
              icon="i-lucide-link"
            >
              {{ $t('settings.storage.gsync.linked', { url: gsyncHost }) }}
            </UBadge>
            <UBadge
              v-if="state?.readOnly"
              color="neutral"
              variant="subtle"
              size="sm"
              icon="i-lucide-lock"
            >
              {{ $t('settings.storage.gsync.readOnly') }}
            </UBadge>
          </div>
        </template>
        <UFormField :label="$t('settings.storage.gsync.urlLabel')" size="xs">
          <UInput
            v-model="gsyncForm.gsyncUrl"
            placeholder="https://gsync.example.com"
            size="sm"
            class="w-full"
            :ui="{ base: 'font-mono' }"
          />
        </UFormField>
        <UFormField :label="$t('settings.storage.gsync.codeLabel')" size="xs">
          <UInput
            v-model="gsyncForm.code"
            placeholder="gsc_…"
            autocomplete="off"
            size="sm"
            class="w-full"
            :ui="{ base: 'font-mono' }"
          />
        </UFormField>
        <UButton
          color="primary"
          size="sm"
          icon="i-lucide-link"
          :loading="isLinking"
          :disabled="!gsyncForm.gsyncUrl.trim() || !gsyncForm.code.trim()"
          class="justify-center"
          @click="linkGsync"
        >
          {{ state?.gsync ? $t('settings.storage.gsync.relinkButton') : $t('settings.storage.gsync.linkButton') }}
        </UButton>
      </GBlockSection>

      <!-- 1. 저장소 접속 정보 -->
      <GBlockSection
        variant="card"
        as="h3"
        :title="$t('settings.storage.connection.title')"
        :tooltip="$t('settings.storage.connection.tooltip')"
        icon="i-lucide-plug-zap"
        icon-class="text-primary"
        :ui="{ body: 'grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs' }"
      >
        <UFormField
          v-for="field in connectionFields"
          :key="field.key"
          :label="$t(`settings.storage.connection.${field.key}Label`)"
          :help="field.help ? $t(`settings.storage.connection.${field.key}Help`) : undefined"
          :required="field.required"
          size="xs"
          :class="field.wide ? 'lg:col-span-2' : ''"
        >
          <UInput
            v-model="form[field.key]"
            :type="field.secret ? 'password' : 'text'"
            :placeholder="field.key === 'secretAccessKey' && state?.hasSecret ? $t('settings.storage.connection.secretSavedPlaceholder') : field.placeholder"
            :autocomplete="field.secret ? 'new-password' : 'off'"
            size="sm"
            class="w-full"
            :ui="{ base: field.secret ? '' : 'font-mono' }"
          />
        </UFormField>
      </GBlockSection>

      <!-- 2. 폴더 (타임라인 · 사진 · 메모) -->
      <GBlockSection
        variant="card"
        as="h3"
        :title="$t('settings.storage.folders.title')"
        :tooltip="$t('settings.storage.folders.tooltip')"
        icon="i-lucide-folder-tree"
        icon-class="text-primary"
        divided
        :ui="{ body: 'text-xs' }"
      >
        <GBlockSettingRow
          stacked
          :label="$t('settings.storage.folders.root.label')"
          :description="$t('settings.storage.folders.root.description')"
          icon="i-lucide-folder-root"
          :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
        >
          <UInput
            v-model="form.rootFolder"
            :placeholder="$t('settings.storage.folders.root.placeholder')"
            size="sm"
            class="w-full"
            :ui="{ base: 'font-mono' }"
          />
        </GBlockSettingRow>
        <GBlockSettingRow
          v-for="folder in folderRows"
          :key="folder.kind"
          stacked
          :label="$t(`settings.storage.folders.${folder.kind}.label`)"
          :description="$t(`settings.storage.folders.${folder.kind}.description`)"
          :icon="folder.icon"
          :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
        >
          <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-1.5 w-full">
            <UFieldGroup size="sm" class="flex-1 min-w-0">
              <UBadge
                v-if="rootPrefix"
                color="neutral"
                variant="outline"
                class="font-mono text-dimmed max-w-40 truncate"
                :label="rootPrefix"
              />
              <UInput
                v-model="form[folder.field]"
                :placeholder="DEFAULT_STORAGE_FOLDERS[folder.kind]"
                size="sm"
                class="flex-1 min-w-0"
                :ui="{ base: 'font-mono' }"
              >
                <template #trailing>
                  <UBadge
                    v-if="checkOf(folder.kind)"
                    :color="checkOf(folder.kind)!.ok ? 'success' : 'error'"
                    variant="subtle"
                    size="sm"
                  >
                    {{ checkOf(folder.kind)!.ok
                      ? $t('settings.storage.folders.fileCount', { count: f.number(checkOf(folder.kind)!.count), more: checkOf(folder.kind)!.truncated ? '+' : '' })
                      : $t('settings.storage.folders.checkFailed') }}
                  </UBadge>
                </template>
              </UInput>
            </UFieldGroup>
            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              :icon="folder.syncIcon"
              :loading="folder.loading.value"
              :disabled="!state?.configured || isDirty"
              @click="folder.sync()"
            >
              {{ $t(`settings.storage.folders.${folder.kind}.syncButton`) }}
            </UButton>
          </div>
          <p v-if="checkOf(folder.kind)?.error" class="text-[11px] text-error mt-1 break-all">
            {{ checkOf(folder.kind)!.error }}
          </p>
        </GBlockSettingRow>
      </GBlockSection>

      <!-- 저장 · 확인 · 해제 -->
      <div class="flex flex-wrap items-center gap-2">
        <UButton
          color="primary"
          icon="i-lucide-check"
          :loading="isSaving"
          @click="save"
        >
          {{ $t('settings.storage.saveButton') }}
        </UButton>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-plug-zap"
          :loading="isChecking"
          :disabled="!state?.configured || isDirty"
          @click="check"
        >
          {{ $t('settings.storage.checkButton') }}
        </UButton>
        <UButton
          v-if="state?.configured"
          color="error"
          variant="ghost"
          icon="i-lucide-unplug"
          :loading="isRemoving"
          @click="remove"
        >
          {{ $t('settings.storage.removeButton') }}
        </UButton>
        <span v-if="state?.lastCheckedAt" class="text-[11px] text-muted">
          {{ $t('settings.storage.lastChecked') }} <GTime :value="`${state.lastCheckedAt.replace(' ', 'T')}Z`" format="dateTime" />
        </span>
      </div>
      <p v-if="isDirty && state?.configured" class="text-[11px] text-warning">
        {{ $t('settings.storage.unsavedHint') }}
      </p>
    </template>
  </UContainer>
</template>

<script setup lang="ts">
import type { UserStorageCheckResult, UserStorageState } from '#shared/types/domain'
import { DEFAULT_STORAGE_FOLDERS, type StorageFolderKind } from '#shared/utils/storageFolders'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()
const { isSyncingRelay, isSyncingPhotos, isSyncingMemos, triggerTimelineStorageSync, triggerS3PhotoScan, triggerMemoStorageSync } = useActivitySync()

const { data: state, pending, refresh } = useLazyFetch<UserStorageState>('/api/user/storage', {
  key: 'waylog-user-storage'
})

interface StorageForm {
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  rootFolder: string
  timelineFolder: string
  photosFolder: string
  memosFolder: string
}

const form = reactive<StorageForm>({
  endpoint: '',
  bucket: '',
  region: 'auto',
  accessKeyId: '',
  secretAccessKey: '',
  rootFolder: '',
  timelineFolder: DEFAULT_STORAGE_FOLDERS.timeline,
  photosFolder: DEFAULT_STORAGE_FOLDERS.photos,
  memosFolder: DEFAULT_STORAGE_FOLDERS.memos
})

const fromState = (s: UserStorageState): StorageForm => ({
  endpoint: s.endpoint,
  bucket: s.bucket,
  region: s.region || 'auto',
  accessKeyId: s.accessKeyId,
  secretAccessKey: '',
  rootFolder: s.rootFolder || '',
  timelineFolder: s.timelineFolder,
  photosFolder: s.photosFolder,
  memosFolder: s.memosFolder
})

watch(state, (s) => {
  if (s) Object.assign(form, fromState(s))
}, { immediate: true })

/** 저장하지 않은 변경이 있으면 확인 · 가져오기를 막음 (저장된 값으로 실행되므로) */
const isDirty = computed(() => {
  if (!state.value) return false
  const saved = fromState(state.value)
  return (Object.keys(saved) as (keyof StorageForm)[]).some(k => (form[k] || '').trim() !== (saved[k] || '').trim())
})

const connectionFields: { key: keyof StorageForm, placeholder: string, required?: boolean, secret?: boolean, wide?: boolean, help?: boolean }[] = [
  { key: 'endpoint', placeholder: 'https://<account-id>.r2.cloudflarestorage.com', required: true, wide: true, help: true },
  { key: 'bucket', placeholder: 'my-lifelog', required: true },
  { key: 'region', placeholder: 'auto' },
  { key: 'accessKeyId', placeholder: '', required: true },
  { key: 'secretAccessKey', placeholder: '', secret: true, help: true }
]

const folderRows: { kind: StorageFolderKind, field: keyof StorageForm, icon: string, syncIcon: string, loading: Ref<boolean>, sync: () => Promise<void> }[] = [
  { kind: 'timeline', field: 'timelineFolder', icon: 'i-lucide-route', syncIcon: 'i-lucide-cloud-download', loading: isSyncingRelay, sync: () => triggerTimelineStorageSync({ days: 7 }) },
  { kind: 'photos', field: 'photosFolder', icon: 'i-lucide-images', syncIcon: 'i-lucide-scan-search', loading: isSyncingPhotos, sync: () => triggerS3PhotoScan() },
  { kind: 'memos', field: 'memosFolder', icon: 'i-lucide-message-square-text', syncIcon: 'i-lucide-download', loading: isSyncingMemos, sync: () => triggerMemoStorageSync() }
]

const checkResult = ref<UserStorageCheckResult | null>(null)
/** 하위 폴더 입력 앞에 보이는 루트 폴더 (입력 중인 값, 앞뒤 / 정리) */
const rootPrefix = computed(() => {
  const parts = form.rootFolder.split('/').map(p => p.trim()).filter(Boolean)
  return parts.length ? `${parts.join('/')}/` : ''
})

const checkOf = (kind: StorageFolderKind) => checkResult.value?.folders.find(r => r.kind === kind)

// gsync 연결 코드 (코드는 한 번만 쓸 수 있으므로 성공하면 비움)
const gsyncForm = reactive({ gsyncUrl: '', code: '' })
watch(state, (s) => {
  if (s?.gsync && !gsyncForm.gsyncUrl) gsyncForm.gsyncUrl = s.gsync.url
}, { immediate: true })
const gsyncHost = computed(() => {
  try {
    return state.value?.gsync ? new URL(state.value.gsync.url).host : ''
  } catch {
    return state.value?.gsync?.url || ''
  }
})
const isLinking = ref(false)
const linkGsync = async () => {
  isLinking.value = true
  try {
    const res = await $fetch<{ state: UserStorageState, keyReceived: boolean, test: { ok: boolean, error: string | null } }>(
      '/api/user/storage/gsync',
      { method: 'POST', body: { ...gsyncForm } }
    )
    state.value = res.state
    gsyncForm.code = ''
    if (!res.keyReceived) notify.warning(t('settings.storage.gsync.toast.linkedNoKey'))
    else if (!res.test.ok) notify.warning(t('settings.storage.gsync.toast.linkedTestFailed', { error: res.test.error || '-' }))
    else notify.success(t('settings.storage.gsync.toast.linked'))
    if (res.keyReceived) await check()
  } catch (err) {
    notify.fromError(err, t('settings.storage.gsync.toast.linkFailed'))
  } finally {
    isLinking.value = false
  }
}

const isSaving = ref(false)
const isChecking = ref(false)
const isRemoving = ref(false)

const check = async () => {
  isChecking.value = true
  try {
    checkResult.value = await $fetch<UserStorageCheckResult>('/api/user/storage/check', { method: 'POST' })
    if (checkResult.value.ok) notify.success(t('settings.storage.toast.checkOk'))
    else notify.warning(t('settings.storage.toast.checkFailed'))
    await refresh()
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.checkFailed'))
  } finally {
    isChecking.value = false
  }
}

const save = async () => {
  isSaving.value = true
  try {
    state.value = await $fetch<UserStorageState>('/api/user/storage', { method: 'PUT', body: { ...form } })
    notify.success(t('settings.storage.toast.saved'))
    // 저장하면 바로 접속을 확인
    await check()
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.saveFailed'))
  } finally {
    isSaving.value = false
  }
}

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
