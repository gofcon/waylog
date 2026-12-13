<template>
  <div class="space-y-6">
    <!-- 스마트폰 OwnTracks 기기 식별자 등록 폼 -->
    <div class="pb-6 border-b border-zinc-200 dark:border-zinc-800 last:border-b-0 space-y-4">
      <div class="flex items-center justify-between">
        <h4 class="font-bold text-sm text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
          <UIcon name="i-lucide-plus-circle" class="text-primary-500" />
          <span>새 스마트폰 OwnTracks 기기 식별자 등록 (현재 조직 소속)</span>
        </h4>
        <button
          type="button"
          @click="() => refreshSignals()"
          :disabled="isLoadingSignals"
          class="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 flex items-center gap-1 cursor-pointer"
          title="OCI 중계 서버의 최신 신호를 다시 조회합니다"
        >
          <UIcon name="i-lucide-refresh-cw" :class="{ 'animate-spin': isLoadingSignals }" />
          <span>신호 다시 조회</span>
        </button>
      </div>

      <!-- 중계 서버 실시간 수신 신호 칩 -->
      <div class="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-800 space-y-2">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <UIcon name="i-lucide-radio" class="text-primary-500 animate-pulse" />
            <span>중계 서버 최근 감지 신호 (스마트폰 발신 신호)</span>
          </div>
          <span class="text-[10px] text-zinc-500 dark:text-zinc-400">클릭 시 아래 양식에 자동 입력됩니다</span>
        </div>

        <div v-if="detectedSignals.length === 0" class="text-xs text-zinc-500 dark:text-zinc-400 py-1">
          최근 48시간 내 수신된 신호가 없습니다. 스마트폰 OwnTracks 앱에서 "위치 전송" 버튼을 눌러보세요.
        </div>

        <div v-else class="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            v-for="sig in detectedSignals"
            :key="sig.key"
            type="button"
            @click="applyDetectedSignal(sig)"
            class="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-primary-200 dark:border-primary-800/80 bg-primary-50/70 dark:bg-primary-950/30 text-primary-800 dark:text-primary-300 hover:border-primary-400 dark:hover:border-primary-700 transition-all text-xs cursor-pointer shadow-2xs group"
            title="클릭하면 이 스마트폰의 TID 및 기기 식별자가 자동 입력됩니다"
          >
            <span class="w-2 h-2 rounded-full bg-primary-500"></span>
            <span class="font-mono font-bold">TID: {{ sig.tidUpper }}</span>
            <span class="text-[11px] opacity-75 font-mono">({{ sig.username }}/{{ sig.deviceId }})</span>
            <span v-if="sig.battery !== null" class="text-[10px] px-1 py-0.5 rounded bg-primary-100 dark:bg-primary-900/50">🔋{{ sig.battery }}%</span>
            <span class="text-[10px] text-primary-600/80 dark:text-primary-400/80">{{ sig.timeAgo }}</span>
            <span class="text-[10px] bg-primary-600 text-white px-1.5 py-0.5 rounded font-medium group-hover:bg-primary-700">원클릭 입력</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
            기기 표시명 <span class="text-rose-500">*</span>
          </label>
          <input
            type="text"
            v-model="newDevice.device_name"
            placeholder="예: 아빠 갤럭시 S24"
            class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <div>
          <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
            OwnTracks 사용자 이름 (Username) <span class="text-rose-500">*</span>
          </label>
          <input
            type="text"
            v-model="newDevice.owntracks_username"
            placeholder="예: dad, mom, user"
            class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <div>
          <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
            기기 ID (Device ID)
          </label>
          <input
            type="text"
            v-model="newDevice.device_id"
            placeholder="예: galaxy, phone, me"
            class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <div>
          <div class="flex items-center justify-between mb-1">
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300">
              트래커 ID (TID) <span class="text-[10px] text-zinc-500 dark:text-zinc-400 font-normal">(대소문자 무관)</span>
            </label>
            <span class="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono">예: me = ME</span>
          </div>
          <div class="flex items-center gap-1.5">
            <input
              type="text"
              maxlength="2"
              v-model="newDevice.tracker_id"
              placeholder="예: ME, 24"
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono uppercase focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            <UButton
              size="xs"
              color="neutral"
              variant="soft"
              icon="i-lucide-activity"
              :loading="isCheckingSignal"
              @click="handleCheckSignal"
              class="shrink-0 whitespace-nowrap"
              title="입력한 TID의 위치 신호가 중계 서버에 수신되고 있는지 실시간 확인합니다"
            >
              신호 확인
            </UButton>
          </div>
          <div v-if="signalCheckResult" class="mt-1 text-[11px] flex items-center gap-1">
            <UIcon
              :name="signalCheckResult.found ? 'i-lucide-check-circle-2' : 'i-lucide-alert-circle'"
              :class="signalCheckResult.found ? 'text-primary-500' : 'text-amber-500'"
              class="shrink-0"
            />
            <span :class="signalCheckResult.found ? 'text-primary-700 dark:text-primary-400 font-medium' : 'text-amber-700 dark:text-amber-300'">
              {{ signalCheckResult.message }}
            </span>
          </div>
        </div>
      </div>

      <!-- 색상 선택 및 등록 버튼 -->
      <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
        <div class="flex items-center gap-2.5 text-xs">
          <span class="font-medium text-zinc-500">지도/활동 구분 색상:</span>
          <div class="flex items-center gap-1.5">
            <button
              v-for="color in colorPresets"
              :key="color.hex"
              type="button"
              @click="newDevice.color = color.hex"
              :style="{ backgroundColor: color.hex }"
              :class="[
                'w-6 h-6 rounded-full transition-transform cursor-pointer',
                newDevice.color === color.hex ? 'ring-2 ring-offset-2 ring-zinc-400 scale-110' : 'hover:scale-105 opacity-80 hover:opacity-100'
              ]"
              :title="color.name"
            />
          </div>
        </div>

        <UButton
          size="sm"
          color="primary"
          variant="solid"
          icon="i-lucide-check"
          :loading="isSavingDevice"
          @click="handleSaveDevice"
        >
          기기 연동 등록
        </UButton>
      </div>
    </div>

    <!-- 등록된 가족 기기 목록 -->
    <div class="pb-6 border-b border-zinc-200 dark:border-zinc-800 last:border-b-0 space-y-3">
      <div class="flex items-center justify-between">
        <h4 class="font-bold text-sm text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
          <UIcon name="i-lucide-smartphone" class="text-primary-500" />
          <span>등록된 가족 기기 목록 (총 {{ allFamilyDevices.length }}대)</span>
        </h4>
        <button
          type="button"
          @click="emit('refreshDevices')"
          class="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 flex items-center gap-1 cursor-pointer"
        >
          <UIcon name="i-lucide-refresh-cw" />
          <span>새로고침</span>
        </button>
      </div>

      <div v-if="allFamilyDevices.length === 0" class="text-center py-8 text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl text-xs">
        등록된 기기가 없습니다. 위 양식에서 첫 번째 스마트폰을 등록해주세요.
      </div>

      <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div
          v-for="dev in allFamilyDevices"
          :key="dev.id"
          class="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80 flex items-center justify-between gap-3"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div
              class="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 font-bold text-xs shadow-xs"
              :style="{ backgroundColor: dev.color || '#4f46e5' }"
            >
              {{ (dev.tracker_id || dev.owntracks_username || 'D').slice(0, 2).toUpperCase() }}
            </div>
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="font-bold text-xs text-zinc-900 dark:text-zinc-50 truncate">{{ dev.device_name }}</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 border border-zinc-300/60 dark:border-zinc-600 font-mono">
                  TID: {{ dev.tracker_id || '없음' }}
                </span>
                <span
                  v-if="getDeviceSignal(dev)"
                  class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium bg-primary-50 dark:bg-primary-900/50 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-700"
                  :title="`최근 신호: ${getDeviceSignal(dev)?.timeAgo} (${getDeviceSignal(dev)?.timestampKst}) / 배터리 ${getDeviceSignal(dev)?.battery ?? '?'}%`"
                >
                  <span class="w-1.5 h-1.5 rounded-full bg-primary-500 animate-pulse"></span>
                  <span>신호 정상 ({{ getDeviceSignal(dev)?.timeAgo }})</span>
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium bg-zinc-200/70 dark:bg-zinc-700/80 text-zinc-600 dark:text-zinc-200 border border-zinc-300/70 dark:border-zinc-600"
                  title="최근 48시간 내 중계 서버에 수신된 신호가 없습니다. 스마트폰 OwnTracks 앱의 Tracker ID 설정을 확인해주세요."
                >
                  <span class="w-1.5 h-1.5 rounded-full bg-zinc-400 dark:bg-zinc-300"></span>
                  <span>신호 대기</span>
                </span>
              </div>
              <div class="flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 font-mono truncate">
                <span>user: <strong class="text-zinc-800 dark:text-zinc-100">{{ dev.owntracks_username || dev.user_name || '미지정' }}</strong></span>
                <span class="text-zinc-400 dark:text-zinc-500">•</span>
                <span>device: <strong class="text-zinc-800 dark:text-zinc-100">{{ dev.device_id || 'me' }}</strong></span>
              </div>
            </div>
          </div>

          <button
            type="button"
            @click="handleDeleteDevice(dev.id, dev.device_name)"
            class="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-300 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors shrink-0 cursor-pointer"
            title="기기 삭제"
          >
            <UIcon name="i-lucide-trash-2" class="text-sm" />
          </button>
        </div>
      </div>
    </div>

    <!-- 스마트폰 OwnTracks 앱 설정 안내 가이드 -->
    <div class="p-3.5 rounded-xl bg-gof-50/50 dark:bg-gof-900/20 border border-gof-100 dark:border-gof-700/40 space-y-2 text-xs text-gof-900 dark:text-gof-200">
      <p class="font-bold flex items-center gap-1.5 text-xs">
        <UIcon name="i-lucide-help-circle" class="text-gof-600 dark:text-gof-300 text-sm" />
        <span>가족 스마트폰 OwnTracks 앱 설정 방법</span>
      </p>
      <ul class="list-disc pl-4 space-y-1 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
        <li><strong>모드 (Mode)</strong>: HTTP 모드로 설정</li>
        <li><strong>호스트 URL (Host URL)</strong>: <code class="px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 font-mono text-primary-700 dark:text-primary-400 font-bold select-all">{{ (relayUrl || 'http://your-relay-server:8001').replace(/\/+$/, '') }}/api/owntracks?token=&lt;YOUR_AUTH_TOKEN&gt;</code></li>
        <li><strong>인증(Identification) 설정</strong>:
          <ul class="list-circle pl-4 mt-0.5 space-y-0.5">
            <li><strong>사용자 이름 (Username)</strong>: 위에서 등록한 가족 영문 이름(예: <code class="font-mono font-bold text-primary-500">dad</code>, <code class="font-mono font-bold text-primary-500">mom</code>)</li>
            <li><strong>기기 ID (Device ID)</strong>: 스마트폰 모델 또는 고유명(예: <code class="font-mono font-bold text-primary-500">galaxy</code>, <code class="font-mono font-bold text-primary-500">iphone</code>)</li>
            <li><strong>Tracker ID (TID)</strong>: 2자리 식별자(예: <code class="font-mono font-bold text-primary-500">FA</code>, <code class="font-mono font-bold text-primary-500">MO</code>)</li>
          </ul>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DeviceSignal, DeviceSignalsApiResponse, UserDevice } from '#shared/types/domain';

const props = defineProps<{
  activeOrgId: string | null;
  relayUrl: string;
  allFamilyDevices: UserDevice[];
}>();

const emit = defineEmits<{
  (e: 'refreshDevices'): void;
  (e: 'refreshOrg'): void;
}>();

const { notifySuccess, notifyError, notifyWarning, confirmAction } = useAppFeedback();

const { data: signalsData, refresh: refreshSignals, status: signalsStatus } = useLazyFetch<DeviceSignalsApiResponse>('/api/user/devices/signals');

const detectedSignals = computed<DeviceSignal[]>(() => signalsData.value?.signals || []);
const isLoadingSignals = computed(() => signalsStatus.value === 'pending');

const newDevice = reactive({
  device_name: '',
  owntracks_username: '',
  device_id: '',
  tracker_id: '',
  color: '#4f46e5'
});

const isSavingDevice = ref(false);
const isCheckingSignal = ref(false);
const signalCheckResult = ref<{ found: boolean; message: string; signal?: DeviceSignal } | null>(null);

const colorPresets = [
  { name: '인디고', hex: '#4f46e5' },
  { name: '에메랄드', hex: '#10b981' },
  { name: '로즈', hex: '#f43f5e' },
  { name: '앰버', hex: '#f59e0b' },
  { name: '스카이', hex: '#0284c7' },
  { name: '퍼플', hex: '#9333ea' }
];

const getErrorMessage = (err: unknown): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || '알 수 없는 오류';
};

const handleCheckSignal = async () => {
  const tid = (newDevice.tracker_id || '').trim();
  if (!tid) {
    notifyWarning('TID 입력 필요', '확인할 트래커 ID(TID)를 입력해주세요. (예: me, 24)');
    return;
  }
  isCheckingSignal.value = true;
  signalCheckResult.value = null;
  try {
    const res = await $fetch<DeviceSignalsApiResponse>(`/api/user/devices/signals?tid=${encodeURIComponent(tid)}`);
    if (res.queryMatch) {
      signalCheckResult.value = res.queryMatch;
    } else {
      signalCheckResult.value = {
        found: false,
        message: `최근 수신된 신호 중 '${tid.toUpperCase()}' TID를 찾을 수 없습니다.`
      };
    }
    await refreshSignals();
  } catch (err) {
    signalCheckResult.value = {
      found: false,
      message: `신호 확인 실패: ${getErrorMessage(err)}`
    };
  } finally {
    isCheckingSignal.value = false;
  }
};

const applyDetectedSignal = (sig: DeviceSignal) => {
  newDevice.tracker_id = sig.tidUpper || sig.tid || '';
  newDevice.owntracks_username = sig.username || '';
  newDevice.device_id = sig.deviceId || '';
  if (!newDevice.device_name) {
    newDevice.device_name = `${sig.username} 스마트폰 (${sig.deviceId})`;
  }
  signalCheckResult.value = {
    found: true,
    message: `감지된 신호가 자동 입력되었습니다! (${sig.timeAgo} 수신, 배터리 ${sig.battery ?? '?'}%)`,
    signal: sig
  };
};

const getDeviceSignal = (dev: UserDevice): DeviceSignal | null => {
  if (!detectedSignals.value || detectedSignals.value.length === 0) return null;
  const devTid = (dev.tracker_id || '').toLowerCase();
  const devUser = (dev.owntracks_username || '').toLowerCase();
  const devDev = (dev.device_id || '').toLowerCase();

  return detectedSignals.value.find(s => {
    if (devTid && s.tid && s.tid.toLowerCase() === devTid) return true;
    if (devUser && devDev && s.username.toLowerCase() === devUser && s.deviceId.toLowerCase() === devDev) return true;
    return false;
  }) || null;
};

const handleSaveDevice = async () => {
  if (!newDevice.owntracks_username && !newDevice.device_id && !newDevice.tracker_id) {
    notifyWarning('기기 정보 필요', 'OwnTracks 사용자 이름(Username) 또는 기기 ID를 입력해주세요.');
    return;
  }

  const enteredTid = (newDevice.tracker_id || '').trim().toLowerCase();
  if (enteredTid && detectedSignals.value.length > 0) {
    const matched = detectedSignals.value.find(s => s.tid.toLowerCase() === enteredTid);
    if (!matched) {
      const activeTids = detectedSignals.value.map(s => s.tidUpper).filter(Boolean).join(', ');
      const proceed = await confirmAction({
        title: '미감지 TID 확인',
        message:
          `입력하신 TID '${newDevice.tracker_id.toUpperCase()}'에 대한 위치 신호가 최근 중계 서버에 감지되지 않았습니다.\n\n` +
          `스마트폰 OwnTracks 앱 설정(Preferences > Identification > Tracker ID)과 일치하지 않으면 위치 데이터가 동기화되지 않습니다.` +
          (activeTids ? `\n(현재 중계 서버 감지 TID: ${activeTids})` : '') +
          `\n\n그래도 이대로 등록을 진행하시겠습니까?`,
        confirmLabel: '그래도 등록'
      });
      if (!proceed) return;
    }
  }

  isSavingDevice.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/user/devices', {
      method: 'POST',
      body: {
        device_name: newDevice.device_name || `${newDevice.owntracks_username} 기기`,
        owntracks_username: newDevice.owntracks_username,
        device_id: newDevice.device_id,
        tracker_id: newDevice.tracker_id,
        color: newDevice.color,
        organization_id: props.activeOrgId || null
      }
    });
    notifySuccess('기기 연동 완료', res.message);
    newDevice.device_name = '';
    newDevice.tracker_id = '';
    signalCheckResult.value = null;
    emit('refreshDevices');
    emit('refreshOrg');
    await refreshSignals();
  } catch (err) {
    notifyError('기기 등록 실패', getErrorMessage(err));
  } finally {
    isSavingDevice.value = false;
  }
};

const handleDeleteDevice = async (id: string, name: string) => {
  const ok = await confirmAction({
    title: '기기 연동 해제',
    message: `"${name}" 기기 연동을 해제하시겠습니까?`,
    confirmLabel: '연동 해제',
    destructive: true
  });
  if (!ok) return;
  try {
    const res = await $fetch<{ success: boolean; message: string }>(`/api/user/devices/${id}`, {
      method: 'DELETE'
    });
    notifySuccess('기기 삭제 완료', res.message);
    emit('refreshDevices');
    emit('refreshOrg');
  } catch (err) {
    notifyError('기기 삭제 실패', getErrorMessage(err));
  }
};
</script>
