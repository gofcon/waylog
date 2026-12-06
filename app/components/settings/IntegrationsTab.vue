<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
      <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
        <UIcon name="i-lucide-plug" class="text-blue-500" />
        <span>외부 데이터 연동 (Chrome, 웹훅, 타임라인)</span>
      </h2>
      <p class="text-xs text-slate-500 mt-0.5">
        Chrome 브라우저 방문 기록, Google Maps Timeline JSON 파일, 카드 결제 문자 웹훅을 연동합니다.
      </p>
    </div>

    <!-- 1. Google Chrome 방문 기록 설정 -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-500 flex items-center justify-center">
            <UIcon name="i-lucide-globe" class="text-lg" />
          </div>
          <div>
            <h3 class="font-bold text-sm">Chrome 브라우저 히스토리</h3>
            <p class="text-xs text-slate-400">로컬 PC의 Chrome History SQLite 파일을 직접 읽어 당일 방문 사이트를 동기화합니다.</p>
          </div>
        </div>
        <input
          type="checkbox"
          v-model="settings.chrome_enabled"
          class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
        />
      </div>

      <div v-if="settings.chrome_enabled" class="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div>
          <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Chrome History 파일 경로</label>
          <div class="flex gap-2">
            <input
              type="text"
              v-model="settings.chrome_path"
              placeholder="C:\Users\<사용자명>\AppData\Local\Google\Chrome\User Data\Default\History"
              class="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              icon="i-lucide-refresh-cw"
              :loading="isTestingChrome"
              @click="testSyncChrome"
            >
              동기화 테스트
            </UButton>
          </div>
          <p class="text-[11px] text-slate-400 mt-1">
            * 파일 잠금 회피를 위해 자동으로 임시 디렉터리로 복사한 후 안전하게 읽습니다.
          </p>
        </div>
      </div>
    </div>

    <!-- 2. Google Timeline JSON 가져오기 -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-500 flex items-center justify-center">
          <UIcon name="i-lucide-map-pin" class="text-lg" />
        </div>
        <div>
          <h3 class="font-bold text-sm">Google Maps Timeline JSON 가져오기</h3>
          <p class="text-xs text-slate-400">구글 지도 앱에서 내보낸 타임라인 JSON 파일을 업로드하여 위치/경로를 불러옵니다.</p>
        </div>
      </div>

      <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div class="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-5 text-center hover:border-primary-400 transition-colors">
          <UIcon name="i-lucide-upload-cloud" class="text-3xl text-slate-400 mb-1.5" />
          <p class="font-medium text-slate-700 dark:text-slate-200 mb-1">
            Google Timeline JSON 파일을 선택하세요 (.json)
          </p>
          <p class="text-[11px] text-slate-400 mb-3">
            E7 형식 및 온디바이스(semanticSegments) 데이터를 자동으로 파싱하며, 중복은 자동으로 건너뜁니다.
          </p>
          <input
            type="file"
            accept=".json"
            @change="handleTimelineFileUpload"
            class="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-600 hover:file:bg-primary-100 cursor-pointer"
          />
        </div>

        <div v-if="timelineUploadMsg" class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
          {{ timelineUploadMsg }}
        </div>
      </div>
    </div>

    <!-- 3. 카드 결제 / 문자 웹훅 설정 -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-500 flex items-center justify-center">
          <UIcon name="i-lucide-credit-card" class="text-lg" />
        </div>
        <div>
          <h3 class="font-bold text-sm">카드 결제 / 지출 웹훅 (Webhook)</h3>
          <p class="text-xs text-slate-400">스마트폰(Tasker, 문자 전달 앱)에서 결제 문자가 오면 내 로컬 서버로 실시간 POST 전송합니다.</p>
        </div>
      </div>

      <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div>
          <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">웹훅 엔드포인트 URL</label>
          <div class="flex items-center gap-2">
            <input
              type="text"
              readonly
              :value="webhookEndpointUrl"
              class="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-xs text-slate-600 dark:text-slate-300 select-all"
            />
            <UButton size="sm" color="neutral" variant="subtle" icon="i-lucide-copy" @click="copyWebhookUrl">
              복사
            </UButton>
          </div>
        </div>

        <div>
          <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">웹훅 보안 토큰 (Secret Token)</label>
          <input
            type="text"
            v-model="settings.expense_webhook_token"
            class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <div class="p-3.5 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/70 dark:border-slate-800">
          <p class="font-semibold text-slate-700 dark:text-slate-200 mb-1">전송할 JSON 포맷 예시 (HTTP POST):</p>
          <pre class="bg-slate-900 text-slate-200 p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{
  "merchant": "스타벅스 강남점",
  "amount": 5500,
  "payMethod": "현대카드",
  "timestamp": "2026-09-06T15:30:00",
  "category": "expense"
}</code></pre>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SettingsFormState } from '#shared/types/domain';
import { getTodayKst } from '#shared/utils/date';

const props = defineProps<{
  settings: SettingsFormState;
}>();

const { notifySuccess, notifyError } = useAppFeedback();

const isTestingChrome = ref(false);
const timelineUploadMsg = ref('');

const webhookEndpointUrl = computed(() => {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/expense?token=${props.settings.expense_webhook_token}`;
  }
  return `/api/sync/expense?token=${props.settings.expense_webhook_token}`;
});

const copyWebhookUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(webhookEndpointUrl.value);
    notifySuccess('복사 완료', '웹훅 URL이 클립보드에 복사되었습니다.');
  }
};

const getErrorMessage = (err: unknown): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || '알 수 없는 오류';
};

const testSyncChrome = async () => {
  isTestingChrome.value = true;
  try {
    const today = getTodayKst();
    const res = await $fetch<{ success: boolean; message: string; importedCount?: number }>('/api/sync/chrome', {
      method: 'POST',
      body: { date: today }
    });
    if (res.success) {
      notifySuccess('Chrome 동기화 완료', res.message);
    } else {
      notifyError('Chrome 동기화 실패', res.message);
    }
  } catch (err) {
    notifyError('Chrome 동기화 실패', getErrorMessage(err));
  } finally {
    isTestingChrome.value = false;
  }
};

const handleTimelineFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  if (!target.files || target.files.length === 0) return;

  const file = target.files[0];
  const reader = new FileReader();

  reader.onload = async (e) => {
    try {
      const content = e.target?.result as string;
      const res = await $fetch<{ success: boolean; message: string }>('/api/sync/timeline', {
        method: 'POST',
        body: { data: content }
      });
      timelineUploadMsg.value = res.message;
      notifySuccess('타임라인 가져오기 완료', res.message);
    } catch (err) {
      notifyError('타임라인 파일 처리 오류', getErrorMessage(err));
    }
  };

  reader.readAsText(file);
};
</script>
