<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.integrations.photos.localSectionTitle')"
    :tooltip="$t('settings.integrations.photos.localSectionDesc')"
    icon="i-lucide-images"
    icon-class="text-primary-500"
    divided
    :ui="{ body: 'text-xs' }"
  >
    <template #actions>
      <div class="flex items-center gap-1.5 flex-wrap">
        <UBadge
          :color="photoStorage.s3Configured ? 'success' : 'neutral'"
          variant="subtle"
          size="sm"
        >
          {{ photoStorage.s3Configured ? $t('settings.integrations.photos.s3ConnectedBadge', { bucket: photoStorage.bucket }) : $t('settings.integrations.photos.s3NotConfiguredBadge') }}
        </UBadge>
        <UBadge
          v-if="photoStorage.isAuthenticated && photoStorage.linkedS3PhotoCount > 0"
          color="primary"
          variant="soft"
          size="sm"
        >
          {{ $t('settings.integrations.photos.linkedCountBadge', { count: f.number(photoStorage.linkedS3PhotoCount) }) }}
        </UBadge>
        <UButton
          v-if="photoStorage.s3Configured && photoStorage.isAuthenticated"
          to="/activity/photos"
          size="xs"
          color="primary"
          variant="soft"
          icon="i-lucide-arrow-right"
        >
          {{ $t('settings.integrations.photos.goToActivityPhotos') }}
        </UButton>
      </div>
    </template>

    <!-- 1. 직접 업로드 -->
    <GBlockSettingRow
      :label="$t('settings.integrations.photos.localUploadLabel')"
      :description="$t('settings.integrations.photos.localUploadDesc')"
      icon="i-lucide-upload"
      :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <UButton
        size="sm"
        color="primary"
        variant="soft"
        icon="i-lucide-upload"
        @click="openPhotoUploadModal()"
      >
        {{ $t('settings.integrations.photos.uploadNowButton') }}
      </UButton>
    </GBlockSettingRow>

    <!-- 2. 로컬 폴더 및 Google Drive 폴더 (로컬 실행 환경 전용) -->
    <GBlockSettingRow
      v-if="!runtimeInfo?.isVercel"
      stacked
      :label="$t('settings.integrations.photos.localFolderRowLabel')"
      :description="$t('settings.integrations.photos.description')"
      icon="i-lucide-folder-search"
      :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <UFormField :label="$t('settings.integrations.photos.pathsLabel')" size="xs" class="w-full">
        <UTextarea
          v-model="settings.photo_library_paths"
          :rows="3"
          :placeholder="$t('settings.integrations.photos.pathsPlaceholder')"
          size="sm"
          class="w-full font-mono"
        />
        <template #help>
          <i18n-t keypath="settings.integrations.photos.hint" tag="span" class="text-[11px] text-muted">
            <template #highlight>
              <strong>{{ $t('settings.integrations.photos.hintHighlight') }}</strong>
            </template>
          </i18n-t>
        </template>
      </UFormField>
    </GBlockSettingRow>

    <!-- 3. 스마트폰 자동 백업 (Collapsible 가이드) -->
    <GBlockSettingRow
      stacked
      :label="$t('settings.integrations.photos.mobileBackupRowLabel')"
      :description="$t('settings.integrations.photos.mobileBackupRowDesc')"
      icon="i-lucide-smartphone"
      :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <UAccordion :items="cloudPhotoGuideAccordionItems" class="w-full">
        <template #content>
          <div class="pt-2 space-y-3 text-[11px] text-toned">
            <GLoading
              v-if="photoStoragePending"
              variant="inline"
              size="xs"
              :label="$t('settings.integrations.photos.loadingStorage')"
            />

            <!-- 시스템 R2 미설정 안내 -->
            <UAlert
              v-else-if="!photoStorage.s3Configured"
              color="neutral"
              variant="subtle"
              icon="i-lucide-info"
              :title="$t('settings.integrations.photos.s3NotConfiguredTitle')"
              :description="$t('settings.integrations.photos.s3NotConfiguredDesc')"
            />

            <!-- 미로그인 안내 -->
            <UAlert
              v-else-if="!photoStorage.isAuthenticated"
              color="warning"
              variant="subtle"
              icon="i-lucide-log-in"
              :description="$t('settings.integrations.photos.loginRequiredDesc')"
            />

            <template v-else>
              <!-- 공통 R2 연결 정보 표 (복사 버튼 포함) -->
              <div class="overflow-x-auto rounded-xl border border-default">
                <table class="w-full text-left border-collapse">
                  <thead class="bg-muted/60 text-muted border-b border-default">
                    <tr>
                      <th class="px-3 py-1.5 font-semibold">
                        {{ $t('settings.integrations.photos.guide.tableField') }}
                      </th>
                      <th class="px-3 py-1.5 font-semibold">
                        {{ $t('settings.integrations.photos.guide.tableValue') }}
                      </th>
                      <th class="px-3 py-1.5 font-semibold text-right w-16" />
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-default">
                    <tr v-for="row in cloudPhotoConnectionRows" :key="row.key">
                      <td class="px-3 py-2 font-semibold text-default whitespace-nowrap">
                        {{ row.label }}
                      </td>
                      <td class="px-3 py-2 font-mono text-highlighted break-all">
                        {{ row.value }}
                      </td>
                      <td class="px-3 py-2 text-right">
                        <UButton
                          v-if="row.copyValue"
                          size="xs"
                          color="neutral"
                          variant="ghost"
                          icon="i-lucide-copy"
                          :aria-label="$t('settings.integrations.copy')"
                          @click="copyCloudGuideValue(row.copyValue, row.label)"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <!-- OS / 도구별 탭 -->
              <GBlockSectionHeader
                as="h4"
                :title="$t('settings.integrations.photos.guide.appGuideTitle')"
                :ui="{ title: 'text-xs font-semibold text-default' }"
              >
                <template #actions>
                  <UTabs
                    v-model="activePhotoGuideTab"
                    :items="photoGuideTabs"
                    :content="false"
                    size="xs"
                  />
                </template>
              </GBlockSectionHeader>

              <!-- Android FolderSync -->
              <article v-if="activePhotoGuideTab === 'foldersync'" class="space-y-2 text-muted">
                <ol class="list-decimal list-inside space-y-1.5">
                  <li>{{ $t('settings.integrations.photos.guide.fsStep1') }}</li>
                  <li>{{ $t('settings.integrations.photos.guide.fsStep2') }}</li>
                  <li>
                    {{ $t('settings.integrations.photos.guide.fsStep3', { remotePath: `/${photoStorage.bucket}/${photoStorage.userPrefix}` }) }}
                  </li>
                  <li>{{ $t('settings.integrations.photos.guide.fsStep4') }}</li>
                </ol>
              </article>

              <!-- iOS 단축어 (100% 무료 자동 업로드) -->
              <article v-else-if="activePhotoGuideTab === 'iosShortcut'" class="space-y-3 text-muted">
                <!-- 개인 사진 업로드 웹훅 발급 / ON·OFF -->
                <div class="rounded-xl border border-default bg-muted/40 p-3 space-y-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="font-semibold text-highlighted">
                        {{ $t('settings.integrations.photos.guide.iosShortcutWebhookTitle') }}
                      </span>
                      <UBadge
                        v-if="photoStorage.webhookConfigured"
                        :color="photoStorage.webhookEnabled ? 'success' : 'warning'"
                        variant="soft"
                        size="xs"
                      >
                        {{ photoStorage.webhookEnabled ? $t('settings.integrations.photos.guide.webhookActiveBadge') : $t('settings.integrations.photos.guide.webhookPausedBadge') }}
                      </UBadge>
                      <UBadge
                        v-if="photoStorage.webhookReceivedCount > 0"
                        color="primary"
                        variant="subtle"
                        size="xs"
                      >
                        {{ $t('settings.integrations.photos.guide.webhookCountBadge', { count: f.number(photoStorage.webhookReceivedCount) }) }}
                      </UBadge>
                    </div>
                    <USwitch
                      :model-value="photoStorage.webhookConfigured && photoStorage.webhookEnabled"
                      color="primary"
                      size="sm"
                      :disabled="isSavingPhotoWebhook"
                      @update:model-value="handlePhotoWebhookToggle"
                    />
                  </div>

                  <div v-if="!photoStorage.webhookConfigured" class="flex flex-wrap items-center gap-2">
                    <UButton
                      size="xs"
                      color="primary"
                      icon="i-lucide-key-round"
                      :loading="isSavingPhotoWebhook"
                      @click="createPersonalPhotoWebhook"
                    >
                      {{ $t('settings.integrations.photos.guide.webhookCreateButton') }}
                    </UButton>
                    <span class="text-[11px] text-muted">
                      {{ $t('settings.integrations.photos.guide.webhookCreateHint') }}
                    </span>
                  </div>

                  <div v-else class="flex flex-col lg:flex-row items-stretch lg:items-center gap-1.5">
                    <UInput
                      :model-value="personalPhotoWebhookUrl"
                      readonly
                      size="xs"
                      class="flex-1 font-mono"
                      :ui="{ base: 'text-[11px] text-toned select-all' }"
                    />
                    <div class="flex items-center gap-1 shrink-0">
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="subtle"
                        icon="i-lucide-copy"
                        @click="copyCloudGuideValue(personalPhotoWebhookUrl, $t('settings.integrations.photos.guide.iosShortcutWebhookTitle'))"
                      >
                        {{ $t('settings.integrations.copy') }}
                      </UButton>
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="outline"
                        icon="i-lucide-refresh-cw"
                        :loading="isSavingPhotoWebhook"
                        @click="regeneratePersonalPhotoWebhook"
                      >
                        {{ $t('settings.integrations.photos.guide.webhookRegenerateButton') }}
                      </UButton>
                      <UButton
                        size="xs"
                        color="error"
                        variant="soft"
                        icon="i-lucide-unlink"
                        :loading="isDeletingPhotoWebhook"
                        @click="deletePersonalPhotoWebhook"
                      >
                        {{ $t('settings.integrations.photos.guide.webhookUnlinkButton') }}
                      </UButton>
                    </div>
                  </div>
                </div>

                <!-- 5단계 iOS 단축어 구성 가이드 -->
                <ol class="list-decimal list-inside space-y-1.5">
                  <li>{{ $t('settings.integrations.photos.guide.iosScStep1') }}</li>
                  <li>{{ $t('settings.integrations.photos.guide.iosScStep2') }}</li>
                  <li>{{ $t('settings.integrations.photos.guide.iosScStep3') }}</li>
                  <li>{{ $t('settings.integrations.photos.guide.iosScStep4') }}</li>
                  <li>
                    <i18n-t keypath="settings.integrations.photos.guide.iosScStep5" tag="span">
                      <template #chip>
                        <UBadge
                          color="info"
                          variant="soft"
                          size="xs"
                          icon="i-lucide-sparkles"
                          class="mx-0.5 align-middle"
                        >
                          {{ $t('settings.integrations.photos.guide.iosScConvertedChip') }}
                        </UBadge>
                      </template>
                    </i18n-t>
                  </li>
                </ol>

                <p class="text-muted">
                  {{ $t('settings.integrations.photos.guide.iosScNote') }}
                </p>
              </article>

              <!-- iOS PhotoSync -->
              <article v-else-if="activePhotoGuideTab === 'photosync'" class="space-y-2 text-muted">
                <ol class="list-decimal list-inside space-y-1.5">
                  <li>{{ $t('settings.integrations.photos.guide.psStep1') }}</li>
                  <li>
                    {{ $t('settings.integrations.photos.guide.psStep2', { bucket: photoStorage.bucket, prefix: photoStorage.userPrefix }) }}
                  </li>
                  <li>{{ $t('settings.integrations.photos.guide.psStep3') }}</li>
                </ol>
              </article>

              <!-- PC rclone -->
              <article v-else class="space-y-2 text-muted">
                <p>{{ $t('settings.integrations.photos.guide.rcloneDesc') }}</p>
                <div class="relative">
                  <pre class="bg-elevated border border-default text-default p-2.5 pr-16 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{{ rclonePhotoSyncCommand }}</code></pre>
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="subtle"
                    icon="i-lucide-copy"
                    class="absolute top-2 right-2"
                    @click="copyCloudGuideValue(rclonePhotoSyncCommand, 'rclone')"
                  >
                    {{ $t('settings.integrations.copy') }}
                  </UButton>
                </div>
              </article>
            </template>
          </div>
        </template>
      </UAccordion>
    </GBlockSettingRow>
  </GBlockSection>
</template>

<script setup lang="ts">
import type {
  RuntimeInfoState,
  SettingsFormState,
  UserPhotoStorageState
} from '#shared/types/domain'

const settings = defineModel<SettingsFormState>('settings', { required: true })

defineProps<{
  runtimeInfo?: RuntimeInfoState
}>()

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()
const { openPhotoUploadModal } = useActivitySync()

const EMPTY_PHOTO_STORAGE: UserPhotoStorageState = {
  isAuthenticated: false,
  s3Configured: false,
  bucket: '',
  endpointHost: '',
  region: '',
  userPrefix: '',
  linkedS3PhotoCount: 0,
  webhookConfigured: false,
  webhookToken: '',
  webhookEnabled: false,
  webhookLastReceivedAt: null,
  webhookReceivedCount: 0
}

const {
  data: photoStorageData,
  pending: photoStoragePending,
  refresh: refreshPhotoStorage
} = useLazyFetch<UserPhotoStorageState>('/api/user/photo-storage', {
  key: 'waylog-user-photo-storage'
})

const photoStorage = computed<UserPhotoStorageState>(() => photoStorageData.value || EMPTY_PHOTO_STORAGE)

const cloudPhotoGuideAccordionItems = computed(() => [
  {
    label: t('settings.integrations.photos.guide.accordionTitle'),
    icon: 'i-lucide-book-open'
  }
])

const activePhotoGuideTab = ref<'foldersync' | 'iosShortcut' | 'photosync' | 'rclone'>('foldersync')
const photoGuideTabs = computed<{ value: 'foldersync' | 'iosShortcut' | 'photosync' | 'rclone', label: string }[]>(() => [
  { value: 'foldersync', label: t('settings.integrations.photos.guide.tabs.foldersync') },
  { value: 'iosShortcut', label: t('settings.integrations.photos.guide.tabs.iosShortcut') },
  { value: 'photosync', label: t('settings.integrations.photos.guide.tabs.photosync') },
  { value: 'rclone', label: t('settings.integrations.photos.guide.tabs.rclone') }
])

const isSavingPhotoWebhook = ref(false)
const isDeletingPhotoWebhook = ref(false)

const personalPhotoWebhookUrl = computed(() => {
  if (!photoStorage.value.webhookToken) return ''
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/photo?token=${photoStorage.value.webhookToken}`
  }
  return `/api/sync/photo?token=${photoStorage.value.webhookToken}`
})

const createPersonalPhotoWebhook = async () => {
  isSavingPhotoWebhook.value = true
  try {
    await $fetch('/api/user/photo-webhook', {
      method: 'PUT',
      body: { enabled: true }
    })
    await refreshPhotoStorage()
    notify.success(
      t('settings.integrations.photos.guide.toast.createSuccessTitle'),
      t('settings.integrations.photos.guide.toast.createSuccessDesc')
    )
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.guide.toast.saveFailedTitle'))
  } finally {
    isSavingPhotoWebhook.value = false
  }
}

const handlePhotoWebhookToggle = async (nextEnabled: boolean) => {
  isSavingPhotoWebhook.value = true
  try {
    await $fetch('/api/user/photo-webhook', {
      method: 'PUT',
      body: { enabled: nextEnabled }
    })
    await refreshPhotoStorage()
    notify.success(
      t('settings.integrations.photos.guide.toast.toggleSuccessTitle'),
      nextEnabled
        ? t('settings.integrations.photos.guide.toast.enabledDesc')
        : t('settings.integrations.photos.guide.toast.pausedDesc')
    )
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.guide.toast.saveFailedTitle'))
  } finally {
    isSavingPhotoWebhook.value = false
  }
}

const regeneratePersonalPhotoWebhook = async () => {
  const ok = await confirm({
    title: t('settings.integrations.photos.guide.confirm.regenerateTitle'),
    message: t('settings.integrations.photos.guide.confirm.regenerateMessage'),
    confirmLabel: t('settings.integrations.photos.guide.webhookRegenerateButton'),
    color: 'warning'
  })
  if (!ok) return

  isSavingPhotoWebhook.value = true
  try {
    await $fetch('/api/user/photo-webhook', {
      method: 'PUT',
      body: { regenerate: true }
    })
    await refreshPhotoStorage()
    notify.success(
      t('settings.integrations.photos.guide.toast.regenerateSuccessTitle'),
      t('settings.integrations.photos.guide.toast.regenerateSuccessDesc')
    )
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.guide.toast.saveFailedTitle'))
  } finally {
    isSavingPhotoWebhook.value = false
  }
}

const deletePersonalPhotoWebhook = async () => {
  const ok = await confirm({
    title: t('settings.integrations.photos.guide.confirm.unlinkTitle'),
    message: t('settings.integrations.photos.guide.confirm.unlinkMessage'),
    confirmLabel: t('settings.integrations.photos.guide.webhookUnlinkButton'),
    color: 'error'
  })
  if (!ok) return

  isDeletingPhotoWebhook.value = true
  try {
    await $fetch('/api/user/photo-webhook', { method: 'DELETE' })
    await refreshPhotoStorage()
    notify.success(
      t('settings.integrations.photos.guide.toast.unlinkSuccessTitle'),
      t('settings.integrations.photos.guide.toast.unlinkSuccessDesc')
    )
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.guide.toast.unlinkFailedTitle'))
  } finally {
    isDeletingPhotoWebhook.value = false
  }
}

const cloudPhotoEndpointUrl = computed(() =>
  photoStorage.value.endpointHost ? `https://${photoStorage.value.endpointHost}` : ''
)

const cloudPhotoConnectionRows = computed(() => [
  {
    key: 'endpoint',
    label: t('settings.integrations.photos.guide.fieldEndpoint'),
    value: cloudPhotoEndpointUrl.value || '-',
    copyValue: cloudPhotoEndpointUrl.value
  },
  {
    key: 'bucket',
    label: t('settings.integrations.photos.guide.fieldBucket'),
    value: photoStorage.value.bucket || '-',
    copyValue: photoStorage.value.bucket
  },
  {
    key: 'region',
    label: t('settings.integrations.photos.guide.fieldRegion'),
    value: photoStorage.value.region || 'auto',
    copyValue: photoStorage.value.region || 'auto'
  },
  {
    key: 'prefix',
    label: t('settings.integrations.photos.guide.fieldPrefix'),
    value: photoStorage.value.userPrefix ? `/${photoStorage.value.userPrefix}` : '-',
    copyValue: photoStorage.value.userPrefix
  },
  {
    key: 'keys',
    label: t('settings.integrations.photos.guide.fieldKeys'),
    value: t('settings.integrations.photos.guide.fieldKeysDesc'),
    copyValue: ''
  }
])

const rclonePhotoSyncCommand = computed(() => {
  const bucket = photoStorage.value.bucket || 'glog'
  const prefix = photoStorage.value.userPrefix || 'photos/u/USER_ID/'
  return `rclone copy ./Photos r2:${bucket}/${prefix} --exclude "*.mp4" --exclude "*.mov" --progress`
})

const copyCloudGuideValue = (value: string, label: string) => {
  if (navigator.clipboard && value) {
    navigator.clipboard.writeText(value)
    notify.success(
      t('settings.integrations.toast.copiedTitle'),
      t('settings.integrations.photos.guide.copiedFieldToast', { label })
    )
  }
}
</script>
