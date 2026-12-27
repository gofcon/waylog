<template>
  <GBlockSection
    :title="$t('settings.locationSync.title')"
    :tooltip="$t('settings.locationSync.description')"
    icon="i-lucide-refresh-cw"
    variant="plain"
    :ui="{ title: 'text-xl', header: 'pb-3 border-b border-default', body: 'gap-6' }"
  >
    <template #actions>
      <UButton
        to="/activity/location"
        size="sm"
        color="neutral"
        variant="outline"
        icon="i-lucide-map"
      >
        {{ $t('settings.relay.goToGpsSync') }}
      </UButton>
    </template>

    <!-- 개인 저장소 기반 전체 데이터 즉시 동기화 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.locationSync.quickSyncTitle')"
      :tooltip="$t('settings.locationSync.quickSyncDesc')"
      icon="i-lucide-hard-drive-download"
      divided
    >
      <template #actions>
        <div class="flex items-center gap-1.5">
          <span class="text-xs text-muted">{{ $t('settings.locationSync.targetDateLabel') }}</span>
          <UInput
            :model-value="selectedDate"
            type="date"
            size="xs"
            @update:model-value="(val) => { if (val) setDate(String(val)) }"
          />
        </div>
      </template>

      <GBlockSettingRow
        :label="$t('sync.trackStorageLatest')"
        :description="$t('settings.locationSync.trackLatestDesc')"
        icon="i-lucide-navigation"
      >
        <UButton
          size="sm"
          color="primary"
          variant="solid"
          icon="i-lucide-refresh-cw"
          :loading="isSyncingRelay"
          @click="triggerTrackStorageSync()"
        >
          {{ $t('settings.locationSync.runButton') }}
        </UButton>
      </GBlockSettingRow>

      <GBlockSettingRow
        :label="$t('sync.trackStorageByDate', { date: selectedDate })"
        :description="$t('settings.locationSync.trackByDateDesc')"
        icon="i-lucide-calendar-search"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-calendar-search"
          :loading="isSyncingRelay"
          @click="triggerTrackStorageSync({ date: selectedDate })"
        >
          {{ $t('settings.locationSync.runButton') }}
        </UButton>
      </GBlockSettingRow>

      <GBlockSettingRow
        :label="$t('sync.trackStorageFull')"
        :description="$t('settings.locationSync.trackFullDesc')"
        icon="i-lucide-history"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-history"
          :loading="isSyncingRelay"
          @click="triggerTrackStorageSync({ all: true })"
        >
          {{ $t('settings.locationSync.runButton') }}
        </UButton>
      </GBlockSettingRow>

      <GBlockSettingRow
        :label="$t('sync.storageRecent7d')"
        :description="$t('settings.locationSync.timelineStorageDesc')"
        icon="i-lucide-route"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-cloud-download"
          :loading="isSyncingRelay"
          @click="triggerTimelineStorageSync({ days: 7 })"
        >
          {{ $t('settings.locationSync.runButton') }}
        </UButton>
      </GBlockSettingRow>

      <GBlockSettingRow
        :label="$t('sync.memoStorage')"
        :description="$t('settings.locationSync.memoStorageDesc')"
        icon="i-lucide-message-square-text"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-download"
          :loading="isSyncingMemos"
          @click="triggerMemoStorageSync()"
        >
          {{ $t('settings.locationSync.runButton') }}
        </UButton>
      </GBlockSettingRow>

      <GBlockSettingRow
        :label="$t('settings.locationSync.cloudPhotoScanLabel')"
        :description="$t('settings.locationSync.photoAttachDesc')"
        icon="i-lucide-images"
      >
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            size="xs"
            color="primary"
            variant="soft"
            icon="i-lucide-calendar-search"
            :loading="scanningPhotoMode === 's3-date'"
            :disabled="scanningPhotoMode !== null"
            @click="runPhotoScan('s3-date')"
          >
            {{ $t('settings.locationSync.scanS3ByDate') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-scan-search"
            :loading="scanningPhotoMode === 's3-full'"
            :disabled="scanningPhotoMode !== null"
            @click="runPhotoScan('s3-full')"
          >
            {{ $t('settings.locationSync.scanS3Full') }}
          </UButton>
          <UButton
            to="/activity/photos"
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-images"
          >
            {{ $t('settings.locationSync.viewPhotosButton') }}
          </UButton>
        </div>
      </GBlockSettingRow>
    </GBlockSection>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { RuntimeInfoState } from '#shared/types/domain'

defineProps<{
  runtimeInfo?: RuntimeInfoState
}>()

const { selectedDate, setDate } = useSelectedDate()
const {
  isSyncingRelay,
  isSyncingMemos,
  triggerTrackStorageSync,
  triggerTimelineStorageSync,
  triggerMemoStorageSync,
  triggerS3PhotoScan
} = useActivitySync()

const scanningPhotoMode = ref<'s3-date' | 's3-full' | null>(null)
const runPhotoScan = async (mode: 's3-date' | 's3-full') => {
  scanningPhotoMode.value = mode
  try {
    await triggerS3PhotoScan(mode === 's3-date' ? { date: selectedDate.value } : undefined)
  } finally {
    scanningPhotoMode.value = null
  }
}
</script>
