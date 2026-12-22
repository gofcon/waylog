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

      <UTabs
        v-model="activeTab"
        :items="tabItems"
        :content="false"
        variant="link"
        size="sm"
      />

      <!-- ── GSync 연결 ───────────────────────────── -->
      <template v-if="activeTab === 'gsync'">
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
          <UAlert
            v-if="state?.configured && !isLinked"
            color="warning"
            variant="subtle"
            icon="i-lucide-triangle-alert"
            :description="$t('settings.storage.gsync.replacesManual')"
          />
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

        <!-- 연결 후: 받은 정보 (보기만) -->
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
                v-if="state.readOnly"
                color="neutral"
                variant="subtle"
                size="sm"
                icon="i-lucide-lock"
              >
                {{ $t('settings.storage.gsync.readOnly') }}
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

        <!-- 연결 후: 조회 결과 -->
        <SettingsStorageCheckResult
          v-if="isLinked"
          :result="checkResult"
          :checking="isChecking"
          :disabled="!state?.hasSecret"
          :last-checked-at="state?.lastCheckedAt"
          @check="check()"
        />
      </template>

      <!-- ── 고급 설정: 저장소 직접 등록 · 폴더 지정 ───────── -->
      <template v-else>
        <UAlert
          v-if="isLinked"
          color="neutral"
          variant="subtle"
          icon="i-lucide-lock"
          :description="$t('settings.storage.gsync.lockedHint')"
        />

        <!-- 1. 저장소 접속 정보 (gsync 로 연결했으면 보기만) -->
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
            v-for="field in visibleConnectionFields"
            :key="field.key"
            :label="$t(`settings.storage.connection.${field.key}Label`)"
            :help="field.help && !isLinked ? $t(`settings.storage.connection.${field.key}Help`) : undefined"
            :required="field.required && !isLinked"
            size="xs"
            :class="field.wide ? 'lg:col-span-2' : ''"
          >
            <UInput
              v-model="form[field.key]"
              :type="field.secret ? 'password' : 'text'"
              :placeholder="field.key === 'secretAccessKey' && state?.hasSecret ? $t('settings.storage.connection.secretSavedPlaceholder') : field.placeholder"
              :autocomplete="field.secret ? 'new-password' : 'off'"
              :disabled="isLinked"
              size="sm"
              class="w-full"
              :ui="{ base: field.secret ? '' : 'font-mono' }"
            />
          </UFormField>
        </GBlockSection>

        <!-- 2. 폴더 (루트 · 타임라인 · 사진 · 메모) -->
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
              :disabled="isLinked"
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
            <UFieldGroup size="sm" class="w-full min-w-0">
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
                :disabled="isLinked"
                size="sm"
                class="flex-1 min-w-0"
                :ui="{ base: 'font-mono' }"
              />
            </UFieldGroup>
          </GBlockSettingRow>
        </GBlockSection>

        <!-- 저장 · 해제 -->
        <div v-if="!isLinked" class="flex flex-wrap items-center gap-2">
          <UButton
            color="primary"
            icon="i-lucide-check"
            :loading="isSaving"
            @click="save"
          >
            {{ $t('settings.storage.saveButton') }}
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
          <p v-if="isDirty && state?.configured" class="text-[11px] text-warning">
            {{ $t('settings.storage.unsavedHint') }}
          </p>
        </div>

        <!-- 직접 등록한 저장소의 조회 결과 -->
        <SettingsStorageCheckResult
          v-if="state?.configured && !isLinked"
          :result="checkResult"
          :checking="isChecking"
          :disabled="!state.hasSecret || isDirty"
          :last-checked-at="state.lastCheckedAt"
          @check="check()"
        />
      </template>
    </template>
  </UContainer>
</template>

<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import type { UserStorageCheckResult, UserStorageState } from '#shared/types/domain'
import { DEFAULT_STORAGE_FOLDERS, type StorageFolderKind } from '#shared/utils/storageFolders'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()

const { state, pending, refresh } = useUserStorage()

/** gsync 연결 코드로 받은 저장소: 접속 정보 · 폴더는 보기만 (서버도 수정을 막음) */
const isLinked = computed(() => Boolean(state.value?.gsync))
/** 관리자가 gsync 주소를 등록했는지 (저장 · 연결 응답에는 없으므로 마지막 값을 유지) */
const gsyncAvailable = ref(false)
watch(state, (s) => {
  if (typeof s?.gsyncAvailable === 'boolean') gsyncAvailable.value = s.gsyncAvailable
}, { immediate: true })

// ── 탭: GSync 연결 · 고급 설정 (직접 등록한 저장소면 고급 설정부터)
type StorageTab = 'gsync' | 'advanced'
const activeTab = ref<StorageTab>('gsync')
const stopTabInit = watch(state, (s) => {
  if (!s) return
  queueMicrotask(() => stopTabInit())
  if (s.configured && !s.gsync) activeTab.value = 'advanced'
}, { immediate: true })
const tabItems = computed<TabsItem[]>(() => [
  { label: t('settings.storage.tabs.gsync'), value: 'gsync', icon: 'i-lucide-link' },
  { label: t('settings.storage.tabs.advanced'), value: 'advanced', icon: 'i-lucide-sliders-horizontal' }
])

// ── 고급 설정 폼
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

/** 저장하지 않은 변경이 있으면 조회 · 가져오기를 막음 (저장된 값으로 실행되므로) */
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
const visibleConnectionFields = computed(() => isLinked.value ? connectionFields.filter(field => !field.secret) : connectionFields)

const folderRows: { kind: StorageFolderKind, field: keyof StorageForm, icon: string }[] = [
  { kind: 'timeline', field: 'timelineFolder', icon: 'i-lucide-route' },
  { kind: 'photos', field: 'photosFolder', icon: 'i-lucide-images' },
  { kind: 'memos', field: 'memosFolder', icon: 'i-lucide-message-square-text' }
]

/** 하위 폴더 입력 앞에 보이는 루트 폴더 (입력 중인 값, 앞뒤 / 정리) */
const rootPrefix = computed(() => {
  const parts = form.rootFolder.split('/').map(p => p.trim()).filter(Boolean)
  return parts.length ? `${parts.join('/')}/` : ''
})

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
    { label: t('settings.storage.folders.timeline.label'), value: s.paths.timeline || '/' },
    { label: t('settings.storage.folders.photos.label'), value: s.paths.photos || '/' },
    { label: t('settings.storage.folders.memos.label'), value: s.paths.memos || '/' },
    { label: t('settings.storage.gsync.info.key'), value: s.hasSecret ? t('settings.storage.gsync.info.keyReadOnly', { id: s.accessKeyId.slice(-4) }) : t('settings.storage.gsync.info.keyMissing') }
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
    state.value = res.state
    gsyncCode.value = ''
    showRelink.value = false
    activeTab.value = 'gsync'
    if (!res.keyReceived) notify.warning(t('settings.storage.gsync.toast.linkedNoKey'))
    else if (!res.test.ok) notify.warning(t('settings.storage.gsync.toast.linkedTestFailed', { error: res.test.error || '-' }))
    else notify.success(t('settings.storage.gsync.toast.linked'))
    // 연결하면 바로 조회 결과를 보여 줌
    if (res.keyReceived) await check({ quiet: true })
  } catch (err) {
    notify.fromError(err, t('settings.storage.gsync.toast.linkFailed'))
  } finally {
    isLinking.value = false
  }
}

// ── 조회 · 저장 · 해제
const checkResult = ref<UserStorageCheckResult | null>(null)
const isSaving = ref(false)
const isChecking = ref(false)
const isRemoving = ref(false)

/** quiet: 화면을 열 때 · 연결 직후 자동 조회 (성공 알림 없음) */
const check = async (options: { quiet?: boolean } = {}) => {
  isChecking.value = true
  try {
    checkResult.value = await $fetch<UserStorageCheckResult>('/api/user/storage/check', { method: 'POST' })
    if (!checkResult.value.ok) notify.warning(t('settings.storage.toast.checkFailed'))
    else if (!options.quiet) notify.success(t('settings.storage.toast.checkOk'))
    await refresh()
  } catch (err) {
    if (!options.quiet) notify.fromError(err, t('settings.storage.toast.checkFailed'))
  } finally {
    isChecking.value = false
  }
}

const save = async () => {
  isSaving.value = true
  try {
    state.value = await $fetch<UserStorageState>('/api/user/storage', { method: 'PUT', body: { ...form } })
    notify.success(t('settings.storage.toast.saved'))
    // 저장하면 바로 조회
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
    notify.success(t('settings.storage.toast.removed'))
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.removeFailed'))
  } finally {
    isRemoving.value = false
  }
}
</script>
