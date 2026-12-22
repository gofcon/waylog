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

    <!-- 1. 즉시 동기화 실행 (상단 동기화 버튼 기능 통합) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.locationSync.quickSyncTitle')"
      :tooltip="$t('settings.locationSync.quickSyncDesc')"
      icon="i-lucide-satellite"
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
        :label="$t('sync.gpsLatest')"
        :description="$t('settings.locationSync.gpsLatestDesc')"
        icon="i-lucide-satellite"
      >
        <UButton
          size="sm"
          color="primary"
          variant="solid"
          icon="i-lucide-refresh-cw"
          :loading="isSyncingRelay"
          @click="triggerRelaySync()"
        >
          {{ $t('settings.locationSync.runButton') }}
        </UButton>
      </GBlockSettingRow>

      <GBlockSettingRow
        :label="$t('sync.gpsByDate', { date: selectedDate })"
        :description="$t('settings.locationSync.gpsByDateDesc')"
        icon="i-lucide-calendar-search"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-calendar-search"
          :loading="isSyncingRelay"
          @click="triggerRelaySync({ date: selectedDate })"
        >
          {{ $t('settings.locationSync.runButton') }}
        </UButton>
      </GBlockSettingRow>

      <GBlockSettingRow
        :label="$t('sync.gpsFull')"
        :description="$t('settings.locationSync.gpsFullDesc')"
        icon="i-lucide-history"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-history"
          :loading="isSyncingRelay"
          @click="triggerRelaySync({ fullSync: true })"
        >
          {{ $t('settings.locationSync.runButton') }}
        </UButton>
      </GBlockSettingRow>

      <GBlockSettingRow
        v-if="runtimeInfo?.s3Configured"
        :label="$t('settings.locationSync.cloudPhotoScanLabel')"
        :description="$t('settings.locationSync.photoAttachDesc')"
        icon="i-lucide-cloud-download"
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
  triggerRelaySync,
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
