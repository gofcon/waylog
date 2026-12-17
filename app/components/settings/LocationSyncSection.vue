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
      <UButton
        color="primary"
        size="sm"
        icon="i-lucide-check"
        :loading="isSaving"
        @click="emit('save')"
      >
        {{ $t('settings.relay.save') }}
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
        :label="$t('settings.locationSync.storageQuickLabel')"
        :description="$t('settings.locationSync.storageQuickDesc')"
        icon="i-lucide-cloud-download"
      >
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-hard-drive-download"
            :loading="isSyncingRelay"
            @click="triggerTimelineStorageSync({ date: selectedDate })"
          >
            {{ $t('sync.storageByDate', { date: selectedDate }) }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-cloud-download"
            :loading="isSyncingRelay"
            @click="triggerTimelineStorageSync({ days: 7 })"
          >
            {{ $t('sync.storageRecent7d') }}
          </UButton>
        </div>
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

      <GBlockSettingRow
        v-if="!runtimeInfo?.isVercel"
        :label="$t('settings.locationSync.localPhotoScanLabel')"
        :description="settings.photo_library_paths.trim() ? $t('settings.locationSync.localPhotoScanDesc') : $t('settings.locationSync.localPhotoScanEmptyDesc')"
        icon="i-lucide-folder-search"
      >
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            size="xs"
            color="primary"
            variant="soft"
            icon="i-lucide-calendar-search"
            :loading="scanningPhotoMode === 'local-date'"
            :disabled="scanningPhotoMode !== null || !settings.photo_library_paths.trim()"
            @click="runPhotoScan('local-date')"
          >
            {{ $t('settings.locationSync.scanLocalByDate') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-folder-sync"
            :loading="scanningPhotoMode === 'local-full'"
            :disabled="scanningPhotoMode !== null || !settings.photo_library_paths.trim()"
            @click="runPhotoScan('local-full')"
          >
            {{ $t('settings.locationSync.scanLocalFull') }}
          </UButton>
        </div>
      </GBlockSettingRow>
    </GBlockSection>

    <USeparator />

    <!-- 2. Google Maps Timeline JSON 가져오기 (저장소 자동 동기화 + 파일 직접 업로드) -->
    <GBlockSection
      variant="plain"
      as="h3"
      :title="$t('settings.relay.timeline.title')"
      :tooltip="$t('settings.relay.timeline.description')"
      icon="i-lucide-map-pin"
      icon-class="text-primary-500"
      class="text-xs"
    >
      <!-- ① 저장소(S3/R2 · 로컬 경로)에서 동기화 -->
      <GBlockSection
        variant="card"
        as="h4"
        :title="$t('settings.relay.timeline.storage.title')"
        icon="i-lucide-hard-drive-download"
        icon-class="text-primary-500"
        :ui="{ body: 'space-y-3 text-xs' }"
      >
        <template #actions>
          <UBadge
            :color="runtimeInfo?.s3Configured ? 'primary' : 'warning'"
            variant="subtle"
            size="sm"
          >
            {{
              runtimeInfo?.s3Configured
                ? $t('settings.relay.timeline.storage.s3Connected', { bucket: runtimeInfo.s3Bucket })
                : $t('settings.relay.timeline.storage.s3NotConfigured')
            }}
          </UBadge>
        </template>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 items-end">
          <UFormField
            :label="$t('settings.relay.timeline.storage.keyLabel')"
            size="xs"
            class="lg:col-span-2"
          >
            <UInput
              v-model="settings.timeline_storage_key"
              :placeholder="$t('settings.relay.timeline.storage.keyPlaceholder', { userId: '{userId}' })"
              size="sm"
              class="w-full font-mono"
            />
          </UFormField>

          <div class="flex items-center gap-1.5">
            <UButton
              v-if="isSyncingStorageTimeline"
              size="sm"
              color="error"
              variant="outline"
              icon="i-lucide-square"
              @click="cancelStorageTimelineSync"
            >
              {{ $t('settings.relay.stop') }}
            </UButton>
            <UButton
              size="sm"
              color="primary"
              icon="i-lucide-refresh-cw"
              class="flex-1 justify-center"
              :loading="isSyncingStorageTimeline"
              :disabled="isSyncingStorageTimeline"
              @click="syncTimelineFromStorage"
            >
              {{ $t('settings.relay.timeline.storage.syncButton') }}
            </UButton>
          </div>
        </div>

        <!-- 실제 치환 경로 미리보기 및 다중 사용자 안내 -->
        <p class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
          <span>{{ $t('settings.relay.timeline.storage.resolvedPathLabel') }}</span>
          <code class="px-1.5 py-0.5 rounded bg-default border border-default font-mono text-[10px] text-default">
            {{ resolvedTimelineStoragePreview }}
          </code>
        </p>

        <UAlert
          v-if="isSharedNonLocalKey"
          color="warning"
          variant="subtle"
          icon="i-lucide-alert-triangle"
        >
          <template #description>
            <i18n-t keypath="settings.relay.timeline.storage.sharedWarning" tag="span" class="text-[11px]">
              <template #userId>
                <code>{userId}</code>
              </template>
              <template #email>
                <code>{email}</code>
              </template>
              <template #recommended>
                <code>timeline/{userId}/latest.json</code>
              </template>
            </i18n-t>
          </template>
        </UAlert>

        <!-- 저장소 동기화 기간 선택 -->
        <div class="flex flex-wrap items-center gap-1.5 pt-1">
          <span class="text-[11px] font-semibold text-toned mr-1">{{ $t('settings.relay.timeline.storage.rangeLabel') }}</span>
          <UButton
            v-for="opt in storageRangeOptions"
            :key="opt.id"
            size="xs"
            :color="storageSyncRange === opt.id ? 'primary' : 'neutral'"
            :variant="storageSyncRange === opt.id ? 'solid' : 'outline'"
            :disabled="isSyncingStorageTimeline"
            @click="storageSyncRange = opt.id"
          >
            {{ opt.label }}
          </UButton>
        </div>

        <!-- 저장소 동기화 진행률 바 -->
        <div v-if="isSyncingStorageTimeline && storageSyncProgress.totalMatched > 0" class="space-y-1.5 pt-1">
          <div class="flex items-center justify-between text-[11px] text-toned">
            <span>
              {{ $t('settings.relay.timeline.storage.syncingProgress', { processed: f.number(storageSyncProgress.processedCount), total: f.number(storageSyncProgress.totalMatched) }) }}
            </span>
            <span class="font-mono font-semibold">{{ storageSyncPercent }}%</span>
          </div>
          <UProgress :model-value="storageSyncPercent" color="primary" size="sm" />
        </div>

        <!-- 저장소 동기화 결과 배너 -->
        <UAlert
          v-if="storageSyncMsg"
          :color="storageSyncSuccess ? 'primary' : 'error'"
          variant="subtle"
          :icon="storageSyncSuccess ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'"
          :description="storageSyncMsg"
          :close="{ 'aria-label': $t('settings.relay.closeMessage') }"
          @update:open="storageSyncMsg = ''"
        />

        <USeparator />

        <!-- Automate 자동 업로드 + 자동 동기화 연동 안내 -->
        <UAccordion
          :items="automateGuideItems"
          :ui="{ trigger: 'text-[11px] font-semibold text-gof-700 dark:text-gof-300 py-1.5' }"
        >
          <template #automate>
            <div class="space-y-3 pb-2 text-[11px] text-toned">
              <i18n-t keypath="settings.relay.timeline.automate.intro" tag="p" class="leading-relaxed">
                <template #app>
                  <strong>Automate</strong>
                </template>
                <template #copyOwn>
                  <strong>{{ $t('settings.relay.timeline.automate.copyOwnHighlight') }}</strong>
                </template>
                <template #userParam>
                  <code>{{ $t('settings.relay.timeline.automate.userParamCode') }}</code>
                </template>
                <template #userPath>
                  <code>timeline/{userId}/latest.json</code>
                </template>
              </i18n-t>

              <UFormField :label="$t('settings.relay.timeline.automate.step1Title')" size="xs">
                <div class="flex items-center gap-1.5">
                  <UInput
                    :model-value="timelinePresignUrl"
                    readonly
                    size="xs"
                    class="flex-1 font-mono"
                    :ui="{ base: 'text-[10px] text-toned select-all' }"
                  />
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="subtle"
                    icon="i-lucide-copy"
                    @click="copyText(timelinePresignUrl, t('settings.relay.timeline.automate.presignUrlLabel'))"
                  >
                    {{ $t('settings.relay.copy') }}
                  </UButton>
                </div>
                <template #help>
                  <i18n-t keypath="settings.relay.timeline.automate.step1Hint" tag="span" class="text-[10px] text-muted">
                    <template #field>
                      <code>uploadUrl</code>
                    </template>
                    <template #example>
                      <code>jsonDecode(responseBody)["uploadUrl"]</code>
                    </template>
                  </i18n-t>
                </template>
              </UFormField>

              <div class="space-y-1">
                <span class="font-semibold text-default">{{ $t('settings.relay.timeline.automate.step2Title') }}</span>
                <i18n-t keypath="settings.relay.timeline.automate.step2Hint" tag="p" class="text-[10px] text-muted">
                  <template #url>
                    <code>uploadUrl</code>
                  </template>
                  <template #method>
                    <code>PUT</code>
                  </template>
                  <template #content>
                    <code>File</code>
                  </template>
                  <template #file>
                    <code>Timeline.json</code>
                  </template>
                  <template #contentType>
                    <code>application/json</code>
                  </template>
                </i18n-t>
              </div>

              <UFormField :label="$t('settings.relay.timeline.automate.step3Title')" size="xs">
                <div class="flex items-center gap-1.5">
                  <UInput
                    :model-value="timelineAutoSyncUrl"
                    readonly
                    size="xs"
                    class="flex-1 font-mono"
                    :ui="{ base: 'text-[10px] text-toned select-all' }"
                  />
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="subtle"
                    icon="i-lucide-copy"
                    @click="copyText(timelineAutoSyncUrl, t('settings.relay.timeline.automate.autoSyncUrlLabel'))"
                  >
                    {{ $t('settings.relay.copy') }}
                  </UButton>
                </div>
              </UFormField>
            </div>
          </template>
        </UAccordion>
      </GBlockSection>

      <!-- ② 파일 직접 업로드 (수동) -->
      <GBlockSection
        variant="card"
        as="h4"
        :title="$t('settings.relay.timeline.manual.title')"
        icon="i-lucide-upload-cloud"
        icon-class="text-primary-500"
        :ui="{ body: 'space-y-3 text-xs' }"
      >
        <div class="border-2 border-dashed border-default rounded-xl p-5 text-center hover:border-primary-400 transition-colors">
          <UIcon name="i-lucide-upload-cloud" class="text-3xl text-muted mb-1.5" />
          <p class="font-medium text-default mb-1">
            {{ $t('settings.relay.timeline.manual.selectPrompt') }}
          </p>
          <p class="text-[11px] text-muted mb-3">
            {{ $t('settings.relay.timeline.manual.formatHint') }}
          </p>
          <input
            type="file"
            accept=".json,application/json"
            :disabled="isParsingTimeline || isUploadingTimeline"
            class="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-600 hover:file:bg-primary-100 dark:file:bg-primary-950 dark:file:text-primary-300 cursor-pointer disabled:opacity-50"
            @change="handleTimelineFileSelect"
          >
          <div v-if="isParsingTimeline" class="mt-2.5 flex justify-center">
            <GLoading
              variant="inline"
              size="sm"
              :label="$t('settings.relay.timeline.manual.parsing')"
              class="text-primary-600 dark:text-primary-400 font-medium"
            />
          </div>
        </div>

        <!-- 파일 분석 결과 및 기간 필터 선택 -->
        <template v-if="parsedTimelineEntries.length > 0">
          <USeparator />

          <article class="space-y-3">
            <header class="flex flex-wrap items-center justify-between gap-2">
              <div class="space-y-0.5">
                <GIconText
                  as="h5"
                  icon="i-lucide-file-json"
                  icon-class="text-primary-500 text-sm"
                  class="font-bold text-highlighted"
                  :truncate="false"
                >
                  <span>{{ selectedTimelineFileName }}</span>
                  <span class="text-[11px] font-normal text-muted ml-1.5">({{ selectedTimelineFileSizeLabel }})</span>
                </GIconText>
                <p class="text-[11px] text-muted">
                  {{ $t('settings.relay.timeline.manual.summaryCount', { total: f.number(timelineSummary.totalCount), visits: f.number(timelineSummary.visitCount), activities: f.number(timelineSummary.activityCount) }) }}
                  <span v-if="timelineSummary.minDate"> {{ $t('settings.relay.timeline.manual.summaryPeriod', { minDate: timelineSummary.minDate, maxDate: timelineSummary.maxDate }) }}</span>
                </p>
              </div>
              <UButton
                size="xs"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                :disabled="isUploadingTimeline"
                @click="clearParsedTimeline"
              >
                {{ $t('settings.relay.timeline.manual.closeFile') }}
              </UButton>
            </header>

            <!-- 기간 선택 프리셋 -->
            <div class="space-y-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[11px] font-semibold text-toned mr-1">{{ $t('settings.relay.timeline.manual.rangeLabel') }}</span>
                <UButton
                  v-for="preset in timelineRangePresets"
                  :key="preset.id"
                  size="xs"
                  :color="timelineRangeMode === preset.id ? 'primary' : 'neutral'"
                  :variant="timelineRangeMode === preset.id ? 'solid' : 'outline'"
                  :disabled="isUploadingTimeline"
                  @click="timelineRangeMode = preset.id"
                >
                  {{ preset.label }}
                </UButton>
              </div>

              <div v-if="timelineRangeMode === 'custom'" class="flex flex-wrap items-center gap-2 pt-1">
                <UInput
                  v-model="timelineFromDate"
                  type="date"
                  size="xs"
                  :disabled="isUploadingTimeline"
                />
                <span class="text-dimmed">~</span>
                <UInput
                  v-model="timelineToDate"
                  type="date"
                  size="xs"
                  :disabled="isUploadingTimeline"
                />
              </div>
            </div>

            <USeparator />

            <!-- 업로드 실행 영역 -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-default">
                {{ $t('settings.relay.timeline.manual.selectedTargetLabel') }}
                <strong class="text-primary-600 dark:text-primary-400">{{ $t('settings.relay.timeline.manual.countUnit', { count: f.number(filteredTimelineEntries.length) }) }}</strong>
                <span v-if="filteredTimelineEntries.length > 0" class="text-[11px] font-normal text-muted">
                  {{ $t('settings.relay.timeline.manual.chunksInfo', { chunks: f.number(Math.ceil(filteredTimelineEntries.length / TIMELINE_CHUNK_SIZE)) }) }}
                </span>
              </span>

              <div class="flex items-center gap-2">
                <UButton
                  v-if="isUploadingTimeline"
                  size="xs"
                  color="error"
                  variant="outline"
                  icon="i-lucide-square"
                  @click="cancelTimelineUpload"
                >
                  {{ $t('settings.relay.stop') }}
                </UButton>
                <UButton
                  size="sm"
                  color="primary"
                  icon="i-lucide-upload"
                  :loading="isUploadingTimeline"
                  :disabled="filteredTimelineEntries.length === 0 || isUploadingTimeline"
                  @click="startChunkedTimelineUpload"
                >
                  {{ $t('settings.relay.timeline.manual.startImport') }}
                </UButton>
              </div>
            </div>

            <!-- 업로드 진행률 바 -->
            <div v-if="isUploadingTimeline" class="space-y-1.5 pt-1">
              <div class="flex items-center justify-between text-[11px] text-toned">
                <span>
                  {{ $t('settings.relay.timeline.manual.uploadingProgress', { current: timelineUploadProgress.currentChunk, total: timelineUploadProgress.totalChunks }) }}
                </span>
                <span class="font-mono font-semibold">{{ timelineUploadPercent }}%</span>
              </div>
              <UProgress :model-value="timelineUploadPercent" color="primary" size="sm" />
              <p class="text-[11px] text-muted">
                {{ $t('settings.relay.timeline.manual.cumulativeProgress', { imported: f.number(timelineUploadProgress.importedCount), skipped: f.number(timelineUploadProgress.skippedCount) }) }}
              </p>
            </div>
          </article>
        </template>

        <UAlert
          v-if="timelineUploadMsg"
          :color="timelineUploadSuccess ? 'primary' : 'error'"
          variant="subtle"
          :icon="timelineUploadSuccess ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'"
          :description="timelineUploadMsg"
          :close="{ 'aria-label': $t('settings.relay.closeMessage') }"
          @update:open="timelineUploadMsg = ''"
        />
      </GBlockSection>
    </GBlockSection>
  </GBlockSection>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { RuntimeInfoState, SettingsFormState } from '#shared/types/domain'
import {
  parseGoogleTimelineSegments,
  summarizeTimelineEntries,
  type ParsedTimelineEntry
} from '#shared/lib/googleTimelineCore.mjs'

const settings = defineModel<SettingsFormState>('settings', { required: true })

const props = defineProps<{
  runtimeInfo?: RuntimeInfoState
  currentUser?: { id?: string, email?: string, name?: string } | null
  /** 관리자: 공용 토큰, 일반 사용자: 본인 기기 토큰 */
  personalSyncToken?: string
  isSaving?: boolean
}>()

const emit = defineEmits<{
  save: []
}>()

const { t } = useI18n()
const notify = useNotify()
const f = useFormat()
const { selectedDate, setDate } = useSelectedDate()
const {
  isSyncingRelay,
  triggerRelaySync,
  triggerTimelineStorageSync,
  triggerS3PhotoScan,
  triggerLocalPhotoFolderScan
} = useActivitySync()

const scanningPhotoMode = ref<'s3-date' | 's3-full' | 'local-date' | 'local-full' | null>(null)
const runPhotoScan = async (mode: 's3-date' | 's3-full' | 'local-date' | 'local-full') => {
  scanningPhotoMode.value = mode
  try {
    if (mode === 's3-date') {
      await triggerS3PhotoScan({ date: selectedDate.value })
    } else if (mode === 's3-full') {
      await triggerS3PhotoScan()
    } else if (mode === 'local-date') {
      await triggerLocalPhotoFolderScan({ date: selectedDate.value, paths: settings.value.photo_library_paths })
    } else {
      await triggerLocalPhotoFolderScan({ paths: settings.value.photo_library_paths })
    }
  } finally {
    scanningPhotoMode.value = null
  }
}

// ① 저장소(S3/R2 · 로컬 경로)에서 Timeline 동기화 상태
type StorageSyncRange = '7' | '30' | '90' | 'all'
const storageRangeOptions = computed<{ id: StorageSyncRange, label: string }[]>(() => [
  { id: '7', label: t('settings.relay.range.days7') },
  { id: '30', label: t('settings.relay.range.days30') },
  { id: '90', label: t('settings.relay.range.days90') },
  { id: 'all', label: t('settings.relay.range.all') }
])
const storageSyncRange = ref<StorageSyncRange>('30')
const isSyncingStorageTimeline = ref(false)
const storageSyncCancelled = ref(false)
const storageSyncMsg = ref('')
const storageSyncSuccess = ref(true)
const automateGuideItems = computed(() => [
  {
    label: t('settings.relay.timeline.automate.toggle'),
    icon: 'i-lucide-workflow',
    slot: 'automate'
  }
])
const storageSyncProgress = reactive({
  processedCount: 0,
  totalMatched: 0,
  importedCount: 0,
  skippedCount: 0
})

const storageSyncPercent = computed(() => {
  if (storageSyncProgress.totalMatched <= 0) return 0
  return Math.min(100, Math.round((storageSyncProgress.processedCount / storageSyncProgress.totalMatched) * 100))
})

const originPrefix = computed(() => (typeof window !== 'undefined' ? window.location.origin : ''))

const DEFAULT_STORAGE_TEMPLATE = 'timeline/{userId}/latest.json'

const resolvedTimelineStoragePreview = computed(() => {
  const tpl = (settings.value.timeline_storage_key || DEFAULT_STORAGE_TEMPLATE).trim() || DEFAULT_STORAGE_TEMPLATE
  const userSeg = (props.currentUser?.id || 'shared').replace(/[^a-zA-Z0-9._@-]/g, '_')
  const emailSeg = (props.currentUser?.email || props.currentUser?.id || 'shared').replace(/[^a-zA-Z0-9._@-]/g, '_')
  return tpl
    .replace(/\{userId\}/gi, userSeg)
    .replace(/\{email\}/gi, emailSeg)
})

const isSharedNonLocalKey = computed(() => {
  const tpl = (settings.value.timeline_storage_key || '').trim()
  if (!tpl) return false
  if (/^[a-zA-Z]:[\\/]/.test(tpl) || tpl.startsWith('/')) return false
  return !/\{userId\}|\{email\}/i.test(tpl)
})

const timelinePresignUrl = computed(() => {
  const token = props.personalSyncToken || ''
  const key = (settings.value.timeline_storage_key || DEFAULT_STORAGE_TEMPLATE).trim()
  const userParam = props.currentUser?.email || props.currentUser?.id || ''
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  if (userParam) params.set('user', userParam)
  if (key && key !== DEFAULT_STORAGE_TEMPLATE) params.set('key', key)
  const qs = params.toString()
  return `${originPrefix.value}/api/sync/timeline-storage-presign${qs ? `?${qs}` : ''}`
})

const timelineAutoSyncUrl = computed(() => {
  const token = props.personalSyncToken || ''
  const userParam = props.currentUser?.email || props.currentUser?.id || ''
  const params = new URLSearchParams()
  if (token) params.set('token', token)
  if (userParam) params.set('user', userParam)
  params.set('days', '7')
  return `${originPrefix.value}/api/sync/timeline-storage?${params.toString()}`
})

const copyText = (text: string, label: string) => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text)
    notify.success(t('settings.relay.toast.copiedTitle'), t('settings.relay.toast.copiedGeneric', { label }))
  }
}

const cancelStorageTimelineSync = () => {
  storageSyncCancelled.value = true
}

const syncTimelineFromStorage = async () => {
  const storageKey = (settings.value.timeline_storage_key || DEFAULT_STORAGE_TEMPLATE).trim()
  isSyncingStorageTimeline.value = true
  storageSyncCancelled.value = false
  storageSyncMsg.value = ''
  storageSyncProgress.processedCount = 0
  storageSyncProgress.totalMatched = 0
  storageSyncProgress.importedCount = 0
  storageSyncProgress.skippedCount = 0

  try {
    let offset = 0
    let hasMore = true
    let totalInFile = 0
    let lastPath = storageKey

    while (hasMore) {
      if (storageSyncCancelled.value) {
        storageSyncSuccess.value = false
        storageSyncMsg.value = t('settings.relay.timeline.storage.syncCancelled', {
          imported: f.number(storageSyncProgress.importedCount),
          skipped: f.number(storageSyncProgress.skippedCount)
        })
        return
      }

      const res = await $fetch<{
        success: boolean
        storageKey: string
        totalInFile: number
        totalMatched: number
        processedCount: number
        importedCount: number
        skippedCount: number
        nextOffset: number
        hasMore: boolean
        message: string
      }>('/api/sync/timeline-storage', {
        method: 'POST',
        body: {
          storageKey,
          days: storageSyncRange.value === 'all' ? undefined : Number(storageSyncRange.value),
          offset,
          limit: 100
        }
      })

      totalInFile = res.totalInFile
      lastPath = res.storageKey || storageKey
      storageSyncProgress.totalMatched = res.totalMatched
      storageSyncProgress.processedCount += res.processedCount
      storageSyncProgress.importedCount += res.importedCount
      storageSyncProgress.skippedCount += res.skippedCount

      hasMore = Boolean(res.hasMore && res.processedCount > 0)
      offset = res.nextOffset
    }

    storageSyncSuccess.value = true
    storageSyncMsg.value = t('settings.relay.timeline.storage.syncCompleteMsg', {
      path: lastPath,
      imported: f.number(storageSyncProgress.importedCount),
      skipped: f.number(storageSyncProgress.skippedCount),
      total: f.number(totalInFile)
    })
    notify.success(t('settings.relay.toast.storageSyncCompleteTitle'), storageSyncMsg.value)
  } catch (err) {
    storageSyncSuccess.value = false
    storageSyncMsg.value = toErrorMessage(err, t('settings.relay.timeline.storage.syncErrorFallback')) || t('settings.relay.timeline.storage.syncErrorFallback')
    notify.error(t('settings.relay.toast.storageSyncFailedTitle'), storageSyncMsg.value)
  } finally {
    isSyncingStorageTimeline.value = false
  }
}

const TIMELINE_CHUNK_SIZE = 50
type TimelineRangeMode = '7d' | '30d' | '90d' | 'custom' | 'all'
const timelineRangePresets = computed<{ id: TimelineRangeMode, label: string }[]>(() => [
  { id: '7d', label: t('settings.relay.range.days7') },
  { id: '30d', label: t('settings.relay.range.days30') },
  { id: '90d', label: t('settings.relay.range.days90') },
  { id: 'custom', label: t('settings.relay.range.custom') },
  { id: 'all', label: t('settings.relay.range.all') }
])

const isParsingTimeline = ref(false)
const isUploadingTimeline = ref(false)
const timelineUploadCancelled = ref(false)
const timelineUploadMsg = ref('')
const timelineUploadSuccess = ref(true)
const selectedTimelineFileName = ref('')
const selectedTimelineFileSize = ref(0)
const parsedTimelineEntries = shallowRef<ParsedTimelineEntry[]>([])
const timelineRangeMode = ref<TimelineRangeMode>('30d')
const timelineFromDate = ref(dayjs().subtract(30, 'day').format('YYYY-MM-DD'))
const timelineToDate = ref(dayjs().format('YYYY-MM-DD'))
const timelineUploadProgress = reactive({
  currentChunk: 0,
  totalChunks: 0,
  importedCount: 0,
  skippedCount: 0
})

const timelineSummary = computed(() => summarizeTimelineEntries(parsedTimelineEntries.value))
const selectedTimelineFileSizeLabel = computed(() => f.bytes(selectedTimelineFileSize.value))

const effectiveTimelineDateRange = computed(() => {
  const mode = timelineRangeMode.value
  if (mode === 'all') return { from: '', to: '' }
  if (mode === 'custom') {
    return { from: timelineFromDate.value || '', to: timelineToDate.value || '' }
  }
  const anchor = timelineSummary.value.maxDate || dayjs().format('YYYY-MM-DD')
  const days = mode === '7d' ? 6 : mode === '30d' ? 29 : 89
  return {
    from: dayjs(anchor).subtract(days, 'day').format('YYYY-MM-DD'),
    to: anchor
  }
})

const filteredTimelineEntries = computed(() => {
  const { from, to } = effectiveTimelineDateRange.value
  if (!from && !to) return parsedTimelineEntries.value
  return parsedTimelineEntries.value.filter((entry) => {
    if (from && entry.journalDate < from) return false
    if (to && entry.journalDate > to) return false
    return true
  })
})

const timelineUploadPercent = computed(() => {
  if (timelineUploadProgress.totalChunks <= 0) return 0
  return Math.min(100, Math.round((timelineUploadProgress.currentChunk / timelineUploadProgress.totalChunks) * 100))
})

const clearParsedTimeline = () => {
  parsedTimelineEntries.value = []
  selectedTimelineFileName.value = ''
  selectedTimelineFileSize.value = 0
}

const handleTimelineFileSelect = async (event: Event) => {
  const target = event.target as HTMLInputElement
  if (!target.files || target.files.length === 0) return

  const file = target.files[0]!
  target.value = ''

  isParsingTimeline.value = true
  timelineUploadMsg.value = ''
  selectedTimelineFileName.value = file.name
  selectedTimelineFileSize.value = file.size
  parsedTimelineEntries.value = []

  try {
    const text = await file.text()
    let jsonData: unknown
    try {
      jsonData = JSON.parse(text)
    } catch (parseErr: unknown) {
      const msg = parseErr instanceof Error ? parseErr.message : t('settings.relay.timeline.manual.parseErrorFallback')
      throw new Error(t('settings.relay.timeline.manual.invalidJson', { msg }), { cause: parseErr })
    }

    const entries = parseGoogleTimelineSegments(jsonData)
    if (entries.length === 0) {
      timelineUploadSuccess.value = false
      timelineUploadMsg.value = t('settings.relay.timeline.manual.noEntriesFound')
      notify.error(t('settings.relay.toast.noTimelineItemsTitle'), timelineUploadMsg.value)
      return
    }

    parsedTimelineEntries.value = entries
    const summary = summarizeTimelineEntries(entries)
    if (summary.maxDate) {
      timelineToDate.value = summary.maxDate
      timelineFromDate.value = dayjs(summary.maxDate).subtract(30, 'day').format('YYYY-MM-DD')
    }
    timelineRangeMode.value = entries.length <= 100 ? 'all' : '30d'
  } catch (err) {
    timelineUploadSuccess.value = false
    timelineUploadMsg.value = toErrorMessage(err, t('settings.relay.timeline.manual.analyzeErrorFallback')) || t('settings.relay.timeline.manual.analyzeErrorFallback')
    notify.error(t('settings.relay.toast.analyzeErrorTitle'), timelineUploadMsg.value)
  } finally {
    isParsingTimeline.value = false
  }
}

const cancelTimelineUpload = () => {
  timelineUploadCancelled.value = true
}

const startChunkedTimelineUpload = async () => {
  const entries = filteredTimelineEntries.value
  if (entries.length === 0) return

  const totalChunks = Math.ceil(entries.length / TIMELINE_CHUNK_SIZE)
  isUploadingTimeline.value = true
  timelineUploadCancelled.value = false
  timelineUploadMsg.value = ''
  timelineUploadProgress.currentChunk = 0
  timelineUploadProgress.totalChunks = totalChunks
  timelineUploadProgress.importedCount = 0
  timelineUploadProgress.skippedCount = 0

  try {
    for (let i = 0; i < totalChunks; i++) {
      if (timelineUploadCancelled.value) {
        timelineUploadSuccess.value = false
        timelineUploadMsg.value = t('settings.relay.timeline.manual.uploadCancelled', {
          current: i,
          total: totalChunks,
          imported: f.number(timelineUploadProgress.importedCount),
          skipped: f.number(timelineUploadProgress.skippedCount)
        })
        return
      }

      const chunk = entries.slice(i * TIMELINE_CHUNK_SIZE, (i + 1) * TIMELINE_CHUNK_SIZE)
      const res = await $fetch<{ success: boolean, importedCount?: number, skippedCount?: number, message: string }>(
        '/api/sync/timeline',
        {
          method: 'POST',
          body: { entries: chunk }
        }
      )

      timelineUploadProgress.currentChunk = i + 1
      timelineUploadProgress.importedCount += res.importedCount || 0
      timelineUploadProgress.skippedCount += res.skippedCount || 0
    }

    timelineUploadSuccess.value = true
    timelineUploadMsg.value = t('settings.relay.timeline.manual.uploadCompleteMsg', {
      imported: f.number(timelineUploadProgress.importedCount),
      skipped: f.number(timelineUploadProgress.skippedCount)
    })
    notify.success(t('settings.relay.toast.timelineImportCompleteTitle'), timelineUploadMsg.value)
  } catch (err) {
    const msg = toErrorMessage(err, t('settings.relay.timeline.manual.serverSendErrorFallback')) || t('settings.relay.timeline.manual.serverSendErrorFallback')
    timelineUploadSuccess.value = false
    timelineUploadMsg.value = t('settings.relay.timeline.manual.chunkUploadFailed', {
      current: timelineUploadProgress.currentChunk + 1,
      total: totalChunks,
      msg,
      imported: f.number(timelineUploadProgress.importedCount)
    })
    notify.error(t('settings.relay.toast.timelineUploadFailedTitle'), timelineUploadMsg.value)
  } finally {
    isUploadingTimeline.value = false
  }
}
</script>
