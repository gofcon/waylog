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
        :description="$t('settings.storage.gsync.keyMissing')"
      />

      <!-- ── 0. 저장소 연동 방식 선택 (기본: GSync / 선택: GTrace) ── -->
      <GBlockSection
        variant="card"
        as="h3"
        :title="$t('settings.storage.provider.title')"
        :tooltip="$t('settings.storage.provider.tooltip')"
        icon="i-lucide-layers"
        icon-class="text-primary"
        :ui="{ body: 'flex flex-col gap-2 text-xs' }"
      >
        <URadioGroup
          v-model="selectedProvider"
          :items="providerOptions"
          orientation="horizontal"
          size="sm"
          :ui="{ fieldset: 'flex-wrap gap-x-6 gap-y-2' }"
        />
        <p class="text-[11px] text-muted">
          {{ selectedProvider === 'gtrace' ? $t('settings.storage.provider.gtraceHint') : $t('settings.storage.provider.gsyncHint') }}
        </p>
      </GBlockSection>

      <!-- ── 1-A. GSync 연결 (기본) ─────────────────────── -->
      <template v-if="selectedProvider === 'gsync'">
        <UAlert
          v-if="!gsyncAvailable && !isLinked"
          color="neutral"
          variant="subtle"
          icon="i-lucide-info"
          :description="$t('settings.storage.gsync.notAvailable')"
        />

        <!-- 연결 전 (또는 다시 연결): 연결 코드만 넣음. gsync 주소는 관리자 설정 -->
        <GBlockSection
          v-else-if="!isLinked || showRelink"
          variant="card"
          as="h3"
          :title="isLinked ? $t('settings.storage.gsync.relinkTitle') : $t('settings.storage.gsync.title')"
          :tooltip="$t('settings.storage.gsync.tooltip')"
          icon="i-lucide-link"
          icon-class="text-primary"
          :ui="{ body: 'flex flex-col gap-3 text-xs' }"
        >
          <p class="text-muted">
            {{ $t('settings.storage.gsync.steps') }}
          </p>
          <div class="flex flex-col lg:flex-row lg:items-end gap-2">
            <UFormField :label="$t('settings.storage.gsync.codeLabel')" size="xs" class="flex-1 min-w-0">
              <UInput
                v-model="gsyncCode"
                placeholder="gsc_…"
                autocomplete="off"
                size="sm"
                class="w-full"
                :ui="{ base: 'font-mono' }"
                @keydown.enter="linkGsync"
              />
            </UFormField>
            <div class="flex items-center gap-1.5">
              <UButton
                color="primary"
                size="sm"
                icon="i-lucide-link"
                :loading="isLinking"
                :disabled="!gsyncCode.trim()"
                @click="linkGsync"
              >
                {{ isLinked ? $t('settings.storage.gsync.relinkButton') : $t('settings.storage.gsync.linkButton') }}
              </UButton>
              <UButton
                v-if="isLinked"
                color="neutral"
                variant="ghost"
                size="sm"
                @click="showRelink = false"
              >
                {{ $t('settings.storage.gsync.cancelButton') }}
              </UButton>
            </div>
          </div>
        </GBlockSection>

        <!-- 연결 후: 받은 저장소 정보 -->
        <GBlockSection
          v-if="isLinked && state"
          variant="card"
          as="h3"
          :title="$t('settings.storage.gsync.infoTitle')"
          icon="i-lucide-link"
          icon-class="text-primary"
          :ui="{ body: 'text-xs' }"
        >
          <template #actions>
            <div class="flex items-center gap-1.5 flex-wrap justify-end">
              <UBadge
                color="success"
                variant="subtle"
                size="sm"
                icon="i-lucide-link"
              >
                {{ $t('settings.storage.gsync.linked', { url: gsyncHost }) }}
              </UBadge>
              <UBadge
                :color="state.readOnly ? 'neutral' : 'primary'"
                variant="subtle"
                size="sm"
                :icon="state.readOnly ? 'i-lucide-lock' : 'i-lucide-key-round'"
              >
                {{ state.readOnly ? $t('settings.storage.gsync.readOnly') : $t('settings.storage.gsync.readWrite') }}
              </UBadge>
            </div>
          </template>
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            <template v-for="item in linkedInfo" :key="item.label">
              <dt class="text-muted">
                {{ item.label }}
              </dt>
              <dd class="font-mono text-default break-all min-w-0">
                <GTime v-if="item.time" :value="item.value" format="dateTime" />
                <template v-else>
                  {{ item.value }}
                </template>
              </dd>
            </template>
          </dl>
          <template #footer>
            <div class="flex flex-wrap items-center gap-2">
              <UButton
                size="xs"
                color="primary"
                variant="soft"
                icon="i-lucide-folder-sync"
                :disabled="!isAndroidDevice"
                :title="isAndroidDevice ? $t('sync.gsyncAppTooltip') : $t('sync.gsyncAppAndroidOnlyTooltip')"
                @click="triggerGsyncAppSync()"
              >
                {{ $t('sync.gsyncAppSync') }}
              </UButton>
              <UButton
                v-if="!showRelink"
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-link-2"
                @click="showRelink = true"
              >
                {{ $t('settings.storage.gsync.relinkButton') }}
              </UButton>
              <UButton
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
      </template>

      <!-- ── 1-B. GTrace 직접 저장소 연결 (R2 / S3) ─────── -->
      <GBlockSection
        v-else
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
              v-model="gtraceForm.endpoint"
              placeholder="https://<account-id>.r2.cloudflarestorage.com"
              autocomplete="off"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.connection.bucketLabel')" required size="xs">
            <UInput
              v-model="gtraceForm.bucket"
              placeholder="my-bucket"
              autocomplete="off"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.connection.accessKeyIdLabel')" required size="xs">
            <UInput
              v-model="gtraceForm.accessKeyId"
              autocomplete="off"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.connection.secretAccessKeyLabel')" size="xs">
            <UInput
              v-model="gtraceForm.secretAccessKey"
              type="password"
              :placeholder="state?.hasSecret ? $t('settings.storage.connection.secretSavedPlaceholder') : ''"
              autocomplete="new-password"
              size="sm"
              class="w-full"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.folders.root.label')" size="xs">
            <UInput
              v-model="gtraceForm.rootFolder"
              placeholder="gtrace/"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono text-[11px]' }"
            />
          </UFormField>
          <UFormField :label="$t('settings.storage.connection.regionLabel')" size="xs">
            <UInput
              v-model="gtraceForm.region"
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
              :loading="isSavingGtrace"
              :disabled="!gtraceForm.endpoint.trim() || !gtraceForm.bucket.trim() || !gtraceForm.accessKeyId.trim()"
              @click="saveGtraceStorage"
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
              :title="isAndroidDevice ? $t('sync.gtraceAppTooltip') : $t('sync.gsyncAppAndroidOnlyTooltip')"
              @click="triggerGsyncAppSync()"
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

      <!-- ── 2. 고급 설정 (GSync 연결 시 쓰기 권한용 Access Key 등록) ── -->
      <UCollapsible v-if="selectedProvider === 'gsync' && state?.configured" v-model:open="advancedOpen" class="space-y-3">
        <UButton
          color="neutral"
          variant="subtle"
          size="sm"
          icon="i-lucide-key-round"
          trailing-icon="i-lucide-chevron-down"
          block
          :ui="{
            trailingIcon: 'ms-auto transition-transform duration-200 group-data-[state=open]:rotate-180'
          }"
          class="group justify-start"
        >
          {{ $t('settings.storage.tabs.advanced') }}
        </UButton>

        <template #content>
          <GBlockSection
            variant="card"
            as="h3"
            :title="$t('settings.storage.gsync.saveKeyButton')"
            :tooltip="$t('settings.storage.connection.tooltip')"
            icon="i-lucide-key-round"
            icon-class="text-primary"
            :ui="{ body: 'space-y-3 text-xs' }"
          >
            <p class="text-muted">
              {{ $t('settings.storage.gsync.lockedHint') }}
            </p>
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <UFormField
                :label="$t('settings.storage.connection.accessKeyIdLabel')"
                required
                size="xs"
              >
                <UInput
                  v-model="keyForm.accessKeyId"
                  autocomplete="off"
                  size="sm"
                  class="w-full"
                  :ui="{ base: 'font-mono' }"
                />
              </UFormField>
              <UFormField
                :label="$t('settings.storage.connection.secretAccessKeyLabel')"
                required
                size="xs"
              >
                <UInput
                  v-model="keyForm.secretAccessKey"
                  type="password"
                  :placeholder="state.hasSecret ? $t('settings.storage.connection.secretSavedPlaceholder') : ''"
                  autocomplete="new-password"
                  size="sm"
                  class="w-full"
                  @keydown.enter="saveKey"
                />
              </UFormField>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <UButton
                color="primary"
                size="sm"
                icon="i-lucide-check"
                :loading="isSaving"
                :disabled="!keyForm.accessKeyId.trim() || !keyForm.secretAccessKey.trim()"
                @click="saveKey"
              >
                {{ $t('settings.storage.gsync.saveKeyButton') }}
              </UButton>
            </div>
          </GBlockSection>
        </template>
      </UCollapsible>

      <!-- ── 2.5. 폴더 매핑 (명시적 관리) ──────────────── -->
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
        <template v-if="selectedProvider === 'gsync' && isLinked" #actions>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-refresh-cw"
            :loading="isRefreshingGsyncFolders"
            @click="refreshGsyncFolders"
          >
            {{ $t('settings.storage.mapping.refreshGsyncButton') }}
          </UButton>
        </template>

        <!-- GSync 에서 내려온 폴더 목록 (클릭해 원하는 역할에 바로 추가) -->
        <div v-if="selectedProvider === 'gsync' && state.gsyncFolders?.length" class="space-y-1.5">
          <p class="text-[11px] font-medium text-muted">
            {{ $t('settings.storage.mapping.gsyncListTitle', { count: state.gsyncFolders.length }) }}
          </p>
          <ul class="divide-y divide-default rounded-lg border border-default">
            <li
              v-for="gf in state.gsyncFolders"
              :key="gf.id || `${gf.name}-${gf.path}`"
              class="px-2.5 py-2 flex flex-col lg:flex-row lg:items-center gap-2"
            >
              <div class="flex-1 min-w-0 flex flex-wrap items-center gap-1.5">
                <span class="font-medium text-highlighted">{{ gf.name }}</span>
                <code v-if="gf.path" class="font-mono text-[11px] text-toned truncate">{{ relativeGsyncPath(gf.path) }}</code>
                <UBadge color="neutral" variant="subtle" size="xs">
                  {{ gf.category ? `${gf.kind}:${gf.category}` : gf.kind }}
                </UBadge>
              </div>
              <div v-if="gf.path" class="flex items-center gap-1 flex-wrap shrink-0">
                <UButton
                  v-for="role in FOLDER_ROLE_OPTIONS"
                  :key="role.kind"
                  size="xs"
                  :color="isFolderAssigned(role.kind, gf.path) ? 'primary' : 'neutral'"
                  :variant="isFolderAssigned(role.kind, gf.path) ? 'soft' : 'ghost'"
                  @click="toggleFolderAssignment(role.kind, gf.path)"
                >
                  {{ $t(`settings.storage.folders.${role.kind}.shortLabel`) }}
                </UButton>
              </div>
            </li>
          </ul>
        </div>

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

      <!-- ── 3. 조회 결과 ───────────────────────────── -->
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
import { GTRACE_DEFAULT_FOLDERS, normalizeStorageFolder, parseStorageFolderList, type StorageFolderKind, type StorageProvider } from '#shared/utils/storageFolders'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const { triggerGsyncAppSync, isAndroidDevice } = useActivitySync()

const { state, pending, refresh } = useUserStorage()

const selectedProvider = ref<StorageProvider>('gsync')
const providerInitialized = ref(false)
const providerOptions = computed(() => [
  { value: 'gsync', label: t('settings.storage.provider.gsyncLabel') },
  { value: 'gtrace', label: t('settings.storage.provider.gtraceLabel') }
])

const gtraceForm = reactive({
  endpoint: '',
  bucket: '',
  region: 'auto',
  accessKeyId: '',
  secretAccessKey: '',
  rootFolder: GTRACE_DEFAULT_FOLDERS.root as string
})
const gtraceFormInitialized = ref(false)
const isSavingGtrace = ref(false)
let stateMutationSeq = 0

const syncGtraceForm = (s: UserStorageState) => {
  gtraceForm.endpoint = s.endpoint || ''
  gtraceForm.bucket = s.bucket || ''
  gtraceForm.region = s.region || 'auto'
  gtraceForm.accessKeyId = s.accessKeyId || ''
  gtraceForm.secretAccessKey = ''
  gtraceForm.rootFolder = s.provider === 'gtrace' ? (s.rootFolder ?? '') : GTRACE_DEFAULT_FOLDERS.root
  gtraceFormInitialized.value = true
}

const isLinked = computed(() => Boolean(state.value?.gsync))
const gsyncAvailable = ref(false)
watch(state, (s) => {
  if (!s) return
  if (typeof s.gsyncAvailable === 'boolean') gsyncAvailable.value = s.gsyncAvailable
  if (!providerInitialized.value && s.configured) {
    selectedProvider.value = s.provider || 'gsync'
    providerInitialized.value = true
  }
  if (!gtraceFormInitialized.value) {
    syncGtraceForm(s)
    if (!s.configured) gtraceFormInitialized.value = false
  }
}, { immediate: true })

const saveGtraceStorage = async () => {
  if (isSavingGtrace.value) return
  isSavingGtrace.value = true
  let saved = false
  try {
    const isNewGtrace = state.value?.provider !== 'gtrace'
    const updated = await $fetch<UserStorageState>('/api/user/storage', {
      method: 'PUT',
      body: {
        provider: 'gtrace',
        endpoint: gtraceForm.endpoint.trim(),
        bucket: gtraceForm.bucket.trim(),
        region: gtraceForm.region.trim() || 'auto',
        accessKeyId: gtraceForm.accessKeyId.trim(),
        secretAccessKey: gtraceForm.secretAccessKey.trim() || undefined,
        rootFolder: gtraceForm.rootFolder.trim(),
        ...(isNewGtrace
          ? {
              trackFolder: GTRACE_DEFAULT_FOLDERS.track,
              timelineFolder: GTRACE_DEFAULT_FOLDERS.timeline,
              photosFolder: GTRACE_DEFAULT_FOLDERS.photos,
              memosFolder: GTRACE_DEFAULT_FOLDERS.memos,
              draftsFolder: GTRACE_DEFAULT_FOLDERS.drafts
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
    state.value = { ...updated, gsyncAvailable: state.value?.gsyncAvailable }
    selectedProvider.value = updated.provider || 'gtrace'
    providerInitialized.value = true
    syncGtraceForm(updated)
    syncFolderForm(updated)
    saved = true
    notify.success(t('settings.storage.toast.saved'))
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.saveFailed'))
  } finally {
    isSavingGtrace.value = false
  }
  if (saved && state.value?.hasSecret) {
    void check({ quiet: true })
  }
}

// ── 고급 설정 (쓰기 권한용 Access Key 수정)
const advancedOpen = ref(false)
const keyForm = reactive({
  accessKeyId: '',
  secretAccessKey: ''
})

watch(state, (s) => {
  if (!s) return
  keyForm.accessKeyId = s.accessKeyId
  keyForm.secretAccessKey = ''
  if (s.configured && !s.hasSecret) advancedOpen.value = true
}, { immediate: true })

// ── gsync 연결 (코드는 한 번만 쓸 수 있으므로 성공하면 비움)
const gsyncCode = ref('')
const showRelink = ref(false)
const gsyncHost = computed(() => {
  try {
    return state.value?.gsync ? new URL(state.value.gsync.url).host : ''
  } catch {
    return state.value?.gsync?.url || ''
  }
})

/** 연결 후 보여 줄 받은 정보 */
const linkedInfo = computed(() => {
  const s = state.value
  if (!s?.gsync) return []
  const items: { label: string, value: string, time?: boolean }[] = [
    { label: t('settings.storage.gsync.info.server'), value: s.gsync.url },
    { label: t('settings.storage.connection.bucketLabel'), value: s.bucket },
    { label: t('settings.storage.folders.root.label'), value: s.rootFolder || '/' },
    ...(s.paths.track ? [{ label: t('settings.storage.folders.track.label'), value: s.paths.track }] : []),
    { label: t('settings.storage.folders.timeline.label'), value: s.paths.timeline || '/' },
    { label: t('settings.storage.folders.photos.label'), value: s.paths.photos || '/' },
    { label: t('settings.storage.folders.memos.label'), value: s.paths.memos || '/' },
    {
      label: t('settings.storage.gsync.info.key'),
      value: !s.hasSecret
        ? t('settings.storage.gsync.info.keyMissing')
        : s.readOnly
          ? t('settings.storage.gsync.info.keyReadOnly', { id: s.accessKeyId.slice(-4) })
          : t('settings.storage.gsync.info.keyReadWrite', { id: s.accessKeyId.slice(-4) })
    }
  ]
  if (s.gsync.linkedAt) items.push({ label: t('settings.storage.gsync.info.linkedAt'), value: `${s.gsync.linkedAt.replace(' ', 'T')}Z`, time: true })
  return items
})

const isLinking = ref(false)
const linkGsync = async () => {
  if (!gsyncCode.value.trim() || isLinking.value) return
  isLinking.value = true
  try {
    const res = await $fetch<{ state: UserStorageState, keyReceived: boolean, test: { ok: boolean, error: string | null } }>(
      '/api/user/storage/gsync',
      { method: 'POST', body: { code: gsyncCode.value } }
    )
    stateMutationSeq += 1
    state.value = { ...res.state, gsyncAvailable: state.value?.gsyncAvailable }
    syncFolderForm(res.state)
    gsyncCode.value = ''
    showRelink.value = false
    advancedOpen.value = false
    if (!res.keyReceived) notify.warning(t('settings.storage.gsync.toast.linkedNoKey'))
    else if (!res.test.ok) notify.warning(t('settings.storage.gsync.toast.linkedTestFailed', { error: res.test.error || '-' }))
    else notify.success(t('settings.storage.gsync.toast.linked'))
    if (res.keyReceived) await check({ quiet: true })
  } catch (err) {
    notify.fromError(err, t('settings.storage.gsync.toast.linkFailed'))
  } finally {
    isLinking.value = false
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

const relativeGsyncPath = (rawPath: string) => {
  const norm = normalizeStorageFolder(rawPath) || ''
  const root = normalizeStorageFolder(state.value?.rootFolder || '') || ''
  return root && norm.startsWith(root) ? norm.slice(root.length) : norm
}

const fieldOfKind = (kind: StorageFolderKind) =>
  FOLDER_ROLE_OPTIONS.find(o => o.kind === kind)!.field

const isFolderAssigned = (kind: StorageFolderKind, rawPath: string) => {
  const rel = relativeGsyncPath(rawPath)
  if (!rel) return false
  return parseStorageFolderList(folderForm[fieldOfKind(kind)]).includes(rel)
}

const toggleFolderAssignment = (kind: StorageFolderKind, rawPath: string) => {
  const rel = relativeGsyncPath(rawPath)
  if (!rel) return
  const field = fieldOfKind(kind)
  const current = parseStorageFolderList(folderForm[field])
  const alreadyAssigned = current.includes(rel)
  if (alreadyAssigned) {
    folderForm[field] = current.filter(p => p !== rel).join('\n')
    return
  }
  // 새 역할에 배정할 때 다른 역할에 중복 들어있던 같은 경로는 자동 제거
  for (const opt of FOLDER_ROLE_OPTIONS) {
    if (opt.kind === kind) continue
    const other = parseStorageFolderList(folderForm[opt.field])
    if (other.includes(rel)) {
      folderForm[opt.field] = other.filter(p => p !== rel).join('\n')
    }
  }
  folderForm[field] = [...current, rel].join('\n')
}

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
    state.value = { ...updated, gsyncAvailable: state.value?.gsyncAvailable }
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

const isRefreshingGsyncFolders = ref(false)
const refreshGsyncFolders = async () => {
  if (isRefreshingGsyncFolders.value) return
  isRefreshingGsyncFolders.value = true
  try {
    const res = await $fetch<{ state: UserStorageState, folders: unknown[] }>('/api/user/storage/gsync-folders', {
      method: 'POST'
    })
    stateMutationSeq += 1
    state.value = { ...res.state, gsyncAvailable: state.value?.gsyncAvailable }
    syncFolderForm(res.state)
    notify.success(t('settings.storage.mapping.toastRefreshed', { count: res.folders.length }))
    if (state.value?.hasSecret) void check({ quiet: true })
  } catch (err) {
    notify.fromError(err, t('settings.storage.mapping.toastRefreshFailed'))
  } finally {
    isRefreshingGsyncFolders.value = false
  }
}

// ── 조회 · 키 저장 · 해제
const checkResult = ref<UserStorageCheckResult | null>(null)
const isSaving = ref(false)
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

const saveKey = async () => {
  if (!keyForm.accessKeyId.trim() || !keyForm.secretAccessKey.trim() || isSaving.value) return
  isSaving.value = true
  try {
    state.value = await $fetch<UserStorageState>('/api/user/storage', {
      method: 'PUT',
      body: {
        accessKeyId: keyForm.accessKeyId.trim(),
        secretAccessKey: keyForm.secretAccessKey.trim()
      }
    })
    keyForm.secretAccessKey = ''
    advancedOpen.value = false
    notify.success(t('settings.storage.toast.saved'))
    await check({ quiet: true })
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.saveFailed'))
  } finally {
    isSaving.value = false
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
    description: isLinked.value ? t('settings.storage.removeConfirm.gsyncDescription') : t('settings.storage.removeConfirm.description'),
    confirmLabel: t('settings.storage.removeButton'),
    destructive: true
  })
  if (!ok) return
  isRemoving.value = true
  try {
    state.value = await $fetch<UserStorageState>('/api/user/storage', { method: 'DELETE' })
    checkResult.value = null
    showRelink.value = false
    advancedOpen.value = false
    notify.success(t('settings.storage.toast.removed'))
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.removeFailed'))
  } finally {
    isRemoving.value = false
  }
}
</script>
