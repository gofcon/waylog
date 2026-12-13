<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
          <UIcon name="i-lucide-satellite" class="text-amber-500" />
          <span>24시 GPS 수신(Relay) 설정</span>
        </h2>
        <p class="text-xs text-zinc-500 mt-0.5">
          스마트폰 OwnTracks의 Vercel 직접 수신·OCI 중계기 연결 설정 및 Google Maps Timeline JSON 가져오기를 관리합니다.
        </p>
      </div>

      <div class="flex items-center gap-2">
        <NuxtLink to="/activity">
          <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-arrow-right">
            GPS 동기화 이동
          </UButton>
        </NuxtLink>
        <UButton
          color="primary"
          size="sm"
          icon="i-lucide-check"
          :loading="isSaving"
          @click="emit('save')"
        >
          설정 저장
        </UButton>
      </div>
    </div>

    <!-- 결과 메시지 알림 배너 (연결 테스트용) -->
    <div v-if="relayMsg" :class="[
      'p-3 rounded-xl text-xs flex items-center justify-between gap-2',
      relayMsgSuccess
        ? 'bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800'
        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
    ]">
      <div class="flex items-center gap-2">
        <UIcon :name="relayMsgSuccess ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'" class="text-sm shrink-0" />
        <span>{{ relayMsg }}</span>
      </div>
      <button type="button" @click="relayMsg = ''" class="text-xs hover:opacity-80 cursor-pointer">
        <UIcon name="i-lucide-x" />
      </button>
    </div>

    <!-- GPS 수신(Relay) 설정 영역 (Vercel 직접 수신 + OCI 중계기 통합 설정) -->
    <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 shadow-xs space-y-5 text-xs">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-500 flex items-center justify-center">
          <UIcon name="i-lucide-radio" class="text-lg" />
        </div>
        <div>
          <h3 class="font-bold text-sm text-zinc-800 dark:text-zinc-100">GPS 수신(Relay) 설정</h3>
          <p class="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
            Vercel 직접 수신과 OCI 중계기 중 원하는 방식을 설정하거나 둘 다 병행할 수 있습니다. 동기화 시 자동 중복 제거 후 병합됩니다.
          </p>
        </div>
      </div>

      <!-- 3-A. Vercel / 클라우드 직접 OwnTracks HTTP 수신 -->
      <div class="p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-800/40 border border-zinc-200/70 dark:border-zinc-800 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-cloud" class="text-primary-500 text-sm" />
            <span>① Vercel / 클라우드 직접 수신 (OwnTracks HTTP 모드)</span>
          </span>
          <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800">
            별도 중계 서버 불필요
          </span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">OwnTracks HTTP 모드 URL</label>
            <div class="flex items-center gap-1.5">
              <input
                type="text"
                readonly
                :value="owntracksDirectUrl"
                class="flex-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 font-mono text-[11px] text-zinc-600 dark:text-zinc-300 select-all"
              />
              <UButton size="xs" color="neutral" variant="subtle" icon="i-lucide-copy" @click="copyOwntracksUrl">
                복사
              </UButton>
            </div>
          </div>
          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">직접 수신 보안 토큰 (OWNTRACKS_INGEST_TOKEN)</label>
            <input
              type="text"
              v-model="settings.owntracks_ingest_token"
              class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
        </div>
        <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
          * OwnTracks 앱 → <strong>[연결 &gt; 모드: HTTP]</strong>에 위 URL을 붙여넣으면 실시간 좌표가 DB(<code>owntracks_points</code>)에 바로 저장됩니다.
        </p>
      </div>

      <!-- 3-B. OCI 24시 중계기 (선택) -->
      <div class="p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-800/40 border border-zinc-200/70 dark:border-zinc-800 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-server" class="text-amber-500 text-sm" />
            <span>② OCI 중계기 서버 (선택 · 병행 가능)</span>
          </span>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-wifi"
            :loading="isTestingRelay"
            @click="testRelayConnection"
          >
            OCI 연결 테스트
          </UButton>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">OCI 중계기 서버 주소 (URL)</label>
            <input
              type="text"
              v-model="settings.relay_url"
              placeholder="http://your-relay-server:8001 (미사용 시 비워둠)"
              class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="block font-semibold text-zinc-600 dark:text-zinc-300">보안 인증 토큰 (AUTH_TOKEN)</label>
              <span
                v-if="secretStatus.relay_token"
                class="text-[10px] px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950 text-primary-700 dark:text-primary-400 font-semibold"
              >
                {{ envStatus.relay_token ? '.env 설정됨' : '저장됨 (보호됨)' }}
              </span>
            </div>
            <input
              type="password"
              v-model="settings.relay_token"
              :placeholder="secretStatus.relay_token ? '저장된 토큰 유지 (변경 시에만 새로 입력)' : '중계 서버 인증 토큰 입력'"
              class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Google Maps Timeline JSON 가져오기 -->
    <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 shadow-xs space-y-4">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-950/60 text-primary-500 flex items-center justify-center">
          <UIcon name="i-lucide-map-pin" class="text-lg" />
        </div>
        <div>
          <h3 class="font-bold text-sm">Google Maps Timeline JSON 가져오기</h3>
          <p class="text-xs text-zinc-500 dark:text-zinc-400">
            브라우저에서 먼저 파싱한 뒤 기간별로 50건씩 분할 전송하므로 대용량 파일(수십 MB 이상)도 안정적으로 가져올 수 있습니다.
          </p>
        </div>
      </div>

      <div class="space-y-3 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
        <div class="border-2 border-dashed border-zinc-200 dark:border-zinc-700 rounded-2xl p-5 text-center hover:border-primary-400 transition-colors">
          <UIcon name="i-lucide-upload-cloud" class="text-3xl text-zinc-500 dark:text-zinc-400 mb-1.5" />
          <p class="font-medium text-zinc-700 dark:text-zinc-200 mb-1">
            Google Timeline JSON 파일을 선택하세요 (.json)
          </p>
          <p class="text-[11px] text-zinc-500 dark:text-zinc-400 mb-3">
            온디바이스(semanticSegments), Takeout(timelineObjects / E7), geo 좌표 형식을 자동 인식하며 중복은 건너뜁니다.
          </p>
          <input
            type="file"
            accept=".json,application/json"
            :disabled="isParsingTimeline || isUploadingTimeline"
            @change="handleTimelineFileSelect"
            class="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-600 hover:file:bg-primary-100 dark:file:bg-primary-950 dark:file:text-primary-300 cursor-pointer disabled:opacity-50"
          />
          <p v-if="isParsingTimeline" class="mt-2.5 text-primary-600 dark:text-primary-400 font-medium flex items-center justify-center gap-1.5">
            <UIcon name="i-lucide-loader" class="animate-spin text-sm" />
            <span>JSON 파일을 브라우저에서 분석하는 중입니다...</span>
          </p>
        </div>

        <!-- 파일 분석 결과 및 기간 필터 선택 -->
        <div
          v-if="parsedTimelineEntries.length > 0"
          class="p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-800/50 border border-zinc-200/80 dark:border-zinc-700 space-y-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="space-y-0.5">
              <p class="font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-1.5">
                <UIcon name="i-lucide-file-json" class="text-primary-500 text-sm" />
                <span>{{ selectedTimelineFileName }}</span>
                <span class="text-[11px] font-normal text-zinc-500 dark:text-zinc-400">({{ selectedTimelineFileSizeLabel }})</span>
              </p>
              <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
                전체 {{ timelineSummary.totalCount.toLocaleString() }}건 (방문 {{ timelineSummary.visitCount.toLocaleString() }} · 이동 {{ timelineSummary.activityCount.toLocaleString() }})
                <span v-if="timelineSummary.minDate"> · 기간 {{ timelineSummary.minDate }} ~ {{ timelineSummary.maxDate }}</span>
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
              파일 닫기
            </UButton>
          </div>

          <!-- 기간 선택 프리셋 -->
          <div class="space-y-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mr-1">가져올 기간:</span>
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
              <input
                v-model="timelineFromDate"
                type="date"
                :disabled="isUploadingTimeline"
                class="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1 text-xs"
              />
              <span class="text-zinc-400">~</span>
              <input
                v-model="timelineToDate"
                type="date"
                :disabled="isUploadingTimeline"
                class="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1 text-xs"
              />
            </div>
          </div>

          <!-- 업로드 실행 영역 -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
            <span class="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
              선택 기간 대상:
              <strong class="text-primary-600 dark:text-primary-400">{{ filteredTimelineEntries.length.toLocaleString() }}건</strong>
              <span v-if="filteredTimelineEntries.length > 0" class="text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                ({{ Math.ceil(filteredTimelineEntries.length / TIMELINE_CHUNK_SIZE) }}개 묶음 분할 전송)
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
                중지
              </UButton>
              <UButton
                size="sm"
                color="primary"
                icon="i-lucide-upload"
                :loading="isUploadingTimeline"
                :disabled="filteredTimelineEntries.length === 0 || isUploadingTimeline"
                @click="startChunkedTimelineUpload"
              >
                가져오기 시작
              </UButton>
            </div>
          </div>

          <!-- 업로드 진행률 바 -->
          <div v-if="isUploadingTimeline" class="space-y-1.5 pt-1">
            <div class="flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-300">
              <span>
                전송 중... ({{ timelineUploadProgress.currentChunk }} / {{ timelineUploadProgress.totalChunks }} 묶음)
              </span>
              <span class="font-mono font-semibold">{{ timelineUploadPercent }}%</span>
            </div>
            <div class="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
              <div
                class="h-full bg-primary-500 transition-all duration-200"
                :style="{ width: `${timelineUploadPercent}%` }"
              />
            </div>
            <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
              누적 처리: 신규 {{ timelineUploadProgress.importedCount.toLocaleString() }}건 · 중복 {{ timelineUploadProgress.skippedCount.toLocaleString() }}건
            </p>
          </div>
        </div>

        <div
          v-if="timelineUploadMsg"
          :class="[
            'p-3 rounded-xl text-xs font-medium flex items-start justify-between gap-2',
            timelineUploadSuccess
              ? 'bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
          ]"
        >
          <div class="flex items-start gap-2">
            <UIcon :name="timelineUploadSuccess ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'" class="text-sm shrink-0 mt-0.5" />
            <span>{{ timelineUploadMsg }}</span>
          </div>
          <button type="button" @click="timelineUploadMsg = ''" class="text-xs hover:opacity-80 cursor-pointer shrink-0">
            <UIcon name="i-lucide-x" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import type { EnvStatusState, SecretStatusState, SettingsFormState } from '#shared/types/domain';
import {
  parseGoogleTimelineSegments,
  summarizeTimelineEntries,
  type ParsedTimelineEntry
} from '#shared/lib/googleTimelineCore.mjs';

const props = defineProps<{
  settings: SettingsFormState;
  secretStatus: SecretStatusState;
  envStatus: EnvStatusState;
  isSaving?: boolean;
}>();

const emit = defineEmits<{
  (e: 'save'): void;
}>();

const { notifySuccess, notifyError } = useAppFeedback();

const isTestingRelay = ref(false);
const relayMsg = ref('');
const relayMsgSuccess = ref(true);

const TIMELINE_CHUNK_SIZE = 50;
type TimelineRangeMode = '7d' | '30d' | '90d' | 'custom' | 'all';
const timelineRangePresets: { id: TimelineRangeMode; label: string }[] = [
  { id: '7d', label: '최근 7일' },
  { id: '30d', label: '최근 30일' },
  { id: '90d', label: '최근 90일' },
  { id: 'custom', label: '직접 선택' },
  { id: 'all', label: '전체 기간' }
];

const isParsingTimeline = ref(false);
const isUploadingTimeline = ref(false);
const timelineUploadCancelled = ref(false);
const timelineUploadMsg = ref('');
const timelineUploadSuccess = ref(true);
const selectedTimelineFileName = ref('');
const selectedTimelineFileSize = ref(0);
const parsedTimelineEntries = shallowRef<ParsedTimelineEntry[]>([]);
const timelineRangeMode = ref<TimelineRangeMode>('30d');
const timelineFromDate = ref(dayjs().subtract(30, 'day').format('YYYY-MM-DD'));
const timelineToDate = ref(dayjs().format('YYYY-MM-DD'));
const timelineUploadProgress = reactive({
  currentChunk: 0,
  totalChunks: 0,
  importedCount: 0,
  skippedCount: 0
});

const timelineSummary = computed(() => summarizeTimelineEntries(parsedTimelineEntries.value));

const selectedTimelineFileSizeLabel = computed(() => {
  const bytes = selectedTimelineFileSize.value;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
});

const effectiveTimelineDateRange = computed(() => {
  const mode = timelineRangeMode.value;
  if (mode === 'all') return { from: '', to: '' };
  if (mode === 'custom') {
    return { from: timelineFromDate.value || '', to: timelineToDate.value || '' };
  }
  const anchor = timelineSummary.value.maxDate || dayjs().format('YYYY-MM-DD');
  const days = mode === '7d' ? 6 : mode === '30d' ? 29 : 89;
  return {
    from: dayjs(anchor).subtract(days, 'day').format('YYYY-MM-DD'),
    to: anchor
  };
});

const filteredTimelineEntries = computed(() => {
  const { from, to } = effectiveTimelineDateRange.value;
  if (!from && !to) return parsedTimelineEntries.value;
  return parsedTimelineEntries.value.filter((entry) => {
    if (from && entry.journalDate < from) return false;
    if (to && entry.journalDate > to) return false;
    return true;
  });
});

const timelineUploadPercent = computed(() => {
  if (timelineUploadProgress.totalChunks <= 0) return 0;
  return Math.min(100, Math.round((timelineUploadProgress.currentChunk / timelineUploadProgress.totalChunks) * 100));
});

const owntracksDirectUrl = computed(() => {
  const token = props.settings.owntracks_ingest_token || '';
  const suffix = token ? `/api/owntracks/push?token=${token}` : '/api/owntracks/push';
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${suffix}`;
  }
  return suffix;
});

const copyOwntracksUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(owntracksDirectUrl.value);
    notifySuccess('복사 완료', 'OwnTracks 직접 수신 URL이 클립보드에 복사되었습니다.');
  }
};

const getErrorMessage = (err: unknown, fallback: string): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || fallback;
};

const testRelayConnection = async () => {
  isTestingRelay.value = true;
  relayMsg.value = '';
  try {
    const res = await $fetch<{ success: boolean; message: string; totalPoints?: number }>('/api/sync/relay-test', {
      method: 'POST',
      body: {
        url: props.settings.relay_url,
        token: props.settings.relay_token
      }
    });
    relayMsgSuccess.value = res.success;
    relayMsg.value = res.message;
    if (res.success) {
      notifySuccess('중계 서버 연결 확인', res.message);
    } else {
      notifyError('중계 서버 연결 실패', res.message);
    }
  } catch (err) {
    relayMsgSuccess.value = false;
    relayMsg.value = getErrorMessage(err, 'OCI 중계기 연결 실패');
    notifyError('중계 서버 연결 실패', relayMsg.value);
  } finally {
    isTestingRelay.value = false;
  }
};

const clearParsedTimeline = () => {
  parsedTimelineEntries.value = [];
  selectedTimelineFileName.value = '';
  selectedTimelineFileSize.value = 0;
};

const handleTimelineFileSelect = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  if (!target.files || target.files.length === 0) return;

  const file = target.files[0]!;
  // 동일 파일 재선택 시에도 change 이벤트가 동작하도록 초기화
  target.value = '';

  isParsingTimeline.value = true;
  timelineUploadMsg.value = '';
  selectedTimelineFileName.value = file.name;
  selectedTimelineFileSize.value = file.size;
  parsedTimelineEntries.value = [];

  try {
    const text = await file.text();
    let jsonData: unknown;
    try {
      jsonData = JSON.parse(text);
    } catch (parseErr: any) {
      throw new Error(`유효한 JSON 파일이 아닙니다: ${parseErr?.message || '파싱 오류'}`);
    }

    const entries = parseGoogleTimelineSegments(jsonData);
    if (entries.length === 0) {
      timelineUploadSuccess.value = false;
      timelineUploadMsg.value = '파일에서 가져올 수 있는 Google Timeline(방문/이동) 데이터를 찾지 못했습니다. Google 지도 앱에서 내보낸 Timeline.json 또는 Takeout JSON 파일인지 확인해주세요.';
      notifyError('타임라인 항목 없음', timelineUploadMsg.value);
      return;
    }

    parsedTimelineEntries.value = entries;
    const summary = summarizeTimelineEntries(entries);
    if (summary.maxDate) {
      timelineToDate.value = summary.maxDate;
      timelineFromDate.value = dayjs(summary.maxDate).subtract(30, 'day').format('YYYY-MM-DD');
    }
    // 항목 수가 적으면(100건 이하) 바로 전체 기간을 기본 선택
    timelineRangeMode.value = entries.length <= 100 ? 'all' : '30d';
  } catch (err) {
    timelineUploadSuccess.value = false;
    timelineUploadMsg.value = getErrorMessage(err, '파일 분석 중 오류가 발생했습니다.');
    notifyError('타임라인 파일 분석 오류', timelineUploadMsg.value);
  } finally {
    isParsingTimeline.value = false;
  }
};

const cancelTimelineUpload = () => {
  timelineUploadCancelled.value = true;
};

const startChunkedTimelineUpload = async () => {
  const entries = filteredTimelineEntries.value;
  if (entries.length === 0) return;

  const totalChunks = Math.ceil(entries.length / TIMELINE_CHUNK_SIZE);
  isUploadingTimeline.value = true;
  timelineUploadCancelled.value = false;
  timelineUploadMsg.value = '';
  timelineUploadProgress.currentChunk = 0;
  timelineUploadProgress.totalChunks = totalChunks;
  timelineUploadProgress.importedCount = 0;
  timelineUploadProgress.skippedCount = 0;

  try {
    for (let i = 0; i < totalChunks; i++) {
      if (timelineUploadCancelled.value) {
        timelineUploadSuccess.value = false;
        timelineUploadMsg.value = `업로드가 중지되었습니다. (${i}/${totalChunks} 묶음 처리 · 신규 ${timelineUploadProgress.importedCount}건, 중복 ${timelineUploadProgress.skippedCount}건)`;
        return;
      }

      const chunk = entries.slice(i * TIMELINE_CHUNK_SIZE, (i + 1) * TIMELINE_CHUNK_SIZE);
      const res = await $fetch<{ success: boolean; importedCount?: number; skippedCount?: number; message: string }>(
        '/api/sync/timeline',
        {
          method: 'POST',
          body: { entries: chunk }
        }
      );

      timelineUploadProgress.currentChunk = i + 1;
      timelineUploadProgress.importedCount += res.importedCount || 0;
      timelineUploadProgress.skippedCount += res.skippedCount || 0;
    }

    timelineUploadSuccess.value = true;
    timelineUploadMsg.value = `Google Timeline 가져오기 완료: 신규 ${timelineUploadProgress.importedCount.toLocaleString()}건 추가, 중복 ${timelineUploadProgress.skippedCount.toLocaleString()}건 건너뜀.`;
    notifySuccess('타임라인 가져오기 완료', timelineUploadMsg.value);
  } catch (err) {
    const msg = getErrorMessage(err, '서버 전송 중 오류가 발생했습니다.');
    timelineUploadSuccess.value = false;
    timelineUploadMsg.value = `${timelineUploadProgress.currentChunk + 1}/${totalChunks}번째 묶음 업로드 실패: ${msg} (이전까지 신규 ${timelineUploadProgress.importedCount}건 저장됨)`;
    notifyError('타임라인 업로드 실패', timelineUploadMsg.value);
  } finally {
    isUploadingTimeline.value = false;
  }
};
</script>
