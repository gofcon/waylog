<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <UIcon name="i-lucide-satellite" class="text-amber-500" />
          <span>24시 GPS 수신(Relay) 설정</span>
        </h2>
        <p class="text-xs text-slate-500 mt-0.5">
          스마트폰 OwnTracks의 Vercel 직접 수신 및 OCI 중계기 연결 정보를 설정합니다.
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
        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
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
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-5 text-xs">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-500 flex items-center justify-center">
          <UIcon name="i-lucide-radio" class="text-lg" />
        </div>
        <div>
          <h3 class="font-bold text-sm text-slate-800 dark:text-slate-100">GPS 수신(Relay) 설정</h3>
          <p class="text-[11px] text-slate-400 mt-0.5">
            Vercel 직접 수신과 OCI 중계기 중 원하는 방식을 설정하거나 둘 다 병행할 수 있습니다. 동기화 시 자동 중복 제거 후 병합됩니다.
          </p>
        </div>
      </div>

      <!-- 3-A. Vercel / 클라우드 직접 OwnTracks HTTP 수신 -->
      <div class="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-cloud" class="text-teal-500 text-sm" />
            <span>① Vercel / 클라우드 직접 수신 (OwnTracks HTTP 모드)</span>
          </span>
          <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
            별도 중계 서버 불필요
          </span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">OwnTracks HTTP 모드 URL</label>
            <div class="flex items-center gap-1.5">
              <input
                type="text"
                readonly
                :value="owntracksDirectUrl"
                class="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 select-all"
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
              class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
        </div>
        <p class="text-[11px] text-slate-400">
          * OwnTracks 앱 → <strong>[연결 &gt; 모드: HTTP]</strong>에 위 URL을 붙여넣으면 실시간 좌표가 DB(<code>owntracks_points</code>)에 바로 저장됩니다.
        </p>
      </div>

      <!-- 3-B. OCI 24시 중계기 (선택) -->
      <div class="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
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
            <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">OCI 중계기 서버 주소 (URL)</label>
            <input
              type="text"
              v-model="settings.relay_url"
              placeholder="http://your-relay-server:8001 (미사용 시 비워둠)"
              class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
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
              class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { EnvStatusState, SecretStatusState, SettingsFormState } from '#shared/types/domain';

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
</script>
