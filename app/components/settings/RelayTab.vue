<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
      <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
        <UIcon name="i-lucide-satellite" class="text-amber-500" />
        <span>스마트폰 24시 GPS 실시간 수집기 (OCI Relay)</span>
      </h2>
      <p class="text-xs text-slate-500 mt-0.5">
        스마트폰 OwnTracks에서 OCI 클라우드 중계기로 수집된 24시간 실시간 위치 좌표를 로컬 타임라인/일기로 당겨옵니다.
      </p>
    </div>

    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div>
          <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">OCI 중계기 서버 주소 (URL)</label>
          <input
            type="text"
            v-model="settings.relay_url"
            placeholder="http://your-relay-server:8001"
            class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
        <div>
          <div class="flex items-center justify-between mb-1">
            <label class="block font-semibold text-slate-600 dark:text-slate-300">보안 인증 토큰 (AUTH_TOKEN)</label>
            <span
              v-if="secretStatus.relay_token"
              class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 font-semibold"
            >
              {{ envStatus.relay_token ? '.env 설정됨' : '저장됨 (보호됨)' }}
            </span>
          </div>
          <input
            type="password"
            v-model="settings.relay_token"
            :placeholder="secretStatus.relay_token ? '저장된 토큰 유지 (변경 시에만 새로 입력)' : '중계 서버 인증 토큰 입력'"
            class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div class="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <UIcon name="i-lucide-clock" class="text-xs text-slate-400" />
          <span>마지막 동기화 시각: <strong class="text-slate-700 dark:text-slate-200">{{ formatLastSynced(settings.relay_last_synced_at) }}</strong></span>
          <span v-if="settings.relay_last_sync_count" class="text-indigo-600 dark:text-indigo-400 font-bold">({{ settings.relay_last_sync_count }}건)</span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-wifi"
            :loading="isTestingRelay"
            @click="testRelayConnection"
          >
            연결 테스트
          </UButton>
          <UButton
            size="sm"
            color="warning"
            variant="soft"
            icon="i-lucide-history"
            :loading="isSyncingRelay"
            @click="syncRelayLocations({ fullSync: true })"
            title="중계 서버에 남아있는 과거 전체 위치 데이터를 분할하여 재동기화합니다 (중복 항목은 자동 건너뜀)"
          >
            전체 재동기화
          </UButton>
          <UButton
            size="sm"
            color="primary"
            variant="solid"
            icon="i-lucide-cloud-download"
            :loading="isSyncingRelay"
            @click="syncRelayLocations()"
          >
            지금 GPS 동기화
          </UButton>
        </div>
      </div>

      <!-- 특정 날짜 동기화 옵션 -->
      <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 text-xs">
        <div class="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <UIcon name="i-lucide-calendar-search" class="text-sm text-indigo-500 shrink-0" />
          <span class="font-semibold">특정 날짜 지정 동기화</span>
          <span class="text-[11px] text-slate-400 hidden sm:inline">원하는 날짜의 GPS 데이터만 선택적으로 불러옵니다 (마지막 동기화 커서 유지)</span>
        </div>
        <div class="flex items-center gap-2">
          <input
            type="date"
            v-model="relaySyncDate"
            class="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-download"
            :disabled="!relaySyncDate"
            :loading="isSyncingRelay"
            @click="syncRelayLocations({ date: relaySyncDate })"
          >
            해당 날짜 동기화
          </UButton>
        </div>
      </div>

      <!-- 결과 메시지 알림 배너 -->
      <div v-if="relayMsg" :class="[
        'p-3 rounded-xl text-xs flex items-center justify-between gap-2',
        relayMsgSuccess
          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
          : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
      ]">
        <div class="flex items-center gap-2">
          <UIcon :name="relayMsgSuccess ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'" class="text-sm shrink-0" />
          <span>{{ relayMsg }}</span>
        </div>
        <button type="button" @click="relayMsg = ''" class="text-xs hover:opacity-80">
          <UIcon name="i-lucide-x" />
        </button>
      </div>
    </div>

    <!-- Vercel / 클라우드 직접 OwnTracks HTTP 수신 설정 -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3 text-xs">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-500 flex items-center justify-center">
          <UIcon name="i-lucide-radio" class="text-lg" />
        </div>
        <div>
          <h3 class="font-bold text-sm">Vercel / 클라우드 직접 OwnTracks HTTP 수신</h3>
          <p class="text-xs text-slate-400">
            별도 OCI 중계기 없이 스마트폰 OwnTracks 앱(HTTP 모드)에서 이 Waylog 서버로 GPS 좌표를 직접 전송할 수 있습니다.
          </p>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div>
          <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">OwnTracks HTTP 모드 URL</label>
          <div class="flex items-center gap-1.5">
            <input
              type="text"
              readonly
              :value="owntracksDirectUrl"
              class="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 select-all"
            />
            <UButton size="xs" color="neutral" variant="subtle" icon="i-lucide-copy" @click="copyOwntracksUrl">
              복사
            </UButton>
          </div>
        </div>
        <div>
          <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">직접 수신 보안 토큰 (OWNTRACKS_INGEST_TOKEN)</label>
          <input
            type="text"
            v-model="settings.owntracks_ingest_token"
            class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
      </div>
      <p class="text-[11px] text-slate-400">
        * OwnTracks 앱 → <strong>[Connection &gt; Mode: HTTP]</strong>에 위 URL을 붙여넣으면 실시간 좌표가 DB에 쌓이며, 위의 <strong>[지금 GPS 동기화]</strong> 버튼으로 체류지·이동 구간이 자동 생성됩니다.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { EnvStatusState, RelaySyncResponse, SecretStatusState, SettingsFormState } from '#shared/types/domain';
import { formatKstKorean } from '#shared/utils/date';

const props = defineProps<{
  settings: SettingsFormState;
  secretStatus: SecretStatusState;
  envStatus: EnvStatusState;
}>();

const { notifySuccess, notifyError, confirmAction } = useAppFeedback();

const isTestingRelay = ref(false);
const isSyncingRelay = ref(false);
const relaySyncDate = ref('');
const relayMsg = ref('');
const relayMsgSuccess = ref(true);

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

const formatLastSynced = (ts?: string) => {
  if (!ts) return '동기화 기록 없음';
  const formatted = formatKstKorean(ts);
  return formatted ? `${formatted} (한국 시각)` : ts;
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

const syncRelayLocations = async (options?: { fullSync?: boolean; date?: string }) => {
  if (options?.fullSync) {
    const confirmed = await confirmAction({
      title: '전체 GPS 재동기화',
      message: '중계 서버에 저장된 전체 위치 데이터를 처음부터 분할 재동기화할까요?\n이미 등록된 항목은 중복 저장되지 않고 건너뜁니다.',
      confirmLabel: '전체 재동기화'
    });
    if (!confirmed) return;
  }

  isSyncingRelay.value = true;
  relayMsg.value = '';
  try {
    const res = await $fetch<RelaySyncResponse>('/api/sync/relay', {
      method: 'POST',
      body: {
        url: props.settings.relay_url,
        token: props.settings.relay_token,
        fullSync: Boolean(options?.fullSync),
        date: options?.date || undefined
      }
    });
    relayMsgSuccess.value = res.success;
    relayMsg.value = res.message;
    if (res.latestTimestamp) {
      props.settings.relay_last_synced_at = res.latestTimestamp;
      props.settings.relay_last_sync_count = String(res.totalPoints);
    }
    notifySuccess('GPS 동기화 완료', res.message);
  } catch (err) {
    relayMsgSuccess.value = false;
    relayMsg.value = getErrorMessage(err, '동기화 중 오류가 발생했습니다.');
    notifyError('GPS 동기화 실패', relayMsg.value);
  } finally {
    isSyncingRelay.value = false;
  }
};
</script>
