<template>
  <div class="max-w-5xl mx-auto p-3 lg:p-6 space-y-6">
    <!-- Left 패널: 환경 설정 메뉴 네비게이션 (nuxtbase v1.2.3 AppPanelTeleport 사용) -->
    <AppPanelTeleport to="left">
      <nav class="p-3 space-y-4">
          <div class="px-2 pb-2 border-b border-zinc-200/80 dark:border-zinc-800">
            <IconText
              as="h2"
              icon="i-lucide-settings-2"
              icon-class="text-primary-500"
              class="text-xs font-bold text-zinc-800 dark:text-zinc-100"
            >
              환경 설정 메뉴
            </IconText>
          </div>

          <div v-for="group in navGroups" :key="group.title" class="space-y-1">
            <h3 class="px-2 text-[11px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
              {{ group.title }}
            </h3>
            <div class="space-y-0.5">
              <button
                v-for="item in group.items"
                :key="item.id"
                type="button"
                @click="setTab(item.id)"
                :class="[
                  'w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all text-left cursor-pointer',
                  activeTab === item.id
                    ? 'bg-white dark:bg-zinc-900 text-primary-700 dark:text-primary-400 font-bold shadow-xs border border-zinc-200/80 dark:border-zinc-800'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/60 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-200'
                ]"
              >
                <IconText
                  :icon="item.icon"
                  :label="item.label"
                  :icon-class="activeTab === item.id ? 'text-primary-500 size-4' : 'text-zinc-500 dark:text-zinc-400 size-4'"
                  class="gap-2.5"
                />
                <span
                  v-if="item.badge"
                  class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-400 shrink-0"
                >
                  {{ item.badge }}
                </span>
                <span
                  v-else-if="item.tag"
                  class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-400 shrink-0"
                >
                  {{ item.tag }}
                </span>
              </button>
            </div>
          </div>
        </nav>
    </AppPanelTeleport>

    <!-- 모바일 설정 하위 메뉴 선택 -->
    <div class="lg:hidden flex items-center gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
      <IconText
        icon="i-lucide-settings-2"
        icon-class="text-primary-500"
        class="text-xs font-bold text-zinc-700 dark:text-zinc-200 shrink-0"
      >
        설정 메뉴
      </IconText>
      <select
        :value="activeTab"
        aria-label="설정 하위 메뉴 선택"
        class="flex-1 min-w-0 h-8 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary-500 cursor-pointer"
        @change="setTab(($event.target as HTMLSelectElement).value as TabId)"
      >
        <optgroup
          v-for="group in navGroups"
          :key="group.title"
          :label="group.title"
        >
          <option
            v-for="item in group.items"
            :key="item.id"
            :value="item.id"
          >
            {{ item.label }}
          </option>
        </optgroup>
      </select>
    </div>

      <!-- 메인 설정 컨텐츠 영역 -->
      <main class="w-full space-y-6">
        <div v-if="activeTab === 'family'" class="space-y-6">
          <SettingsOrganizationSection
            :org-details="orgDetails"
            :current-user="currentUser"
            :device-count="allFamilyDevices.length"
            @refresh-org="refreshOrgData"
            @refresh-devices="refreshDevices"
          />
          <SettingsDevicesSection
            :active-org-id="orgDetails.activeOrgId"
            :relay-url="settings.relay_url"
            :all-family-devices="allFamilyDevices"
            @refresh-devices="refreshDevices"
            @refresh-org="refreshOrgData"
          />
        </div>

        <SettingsAppearanceTab
          v-else-if="activeTab === 'appearance'"
          :is-saving="isSavingSettings"
          @save="saveSettings"
        />

        <SettingsRelayTab
          v-else-if="activeTab === 'relay'"
          :settings="settings"
          :secret-status="secretStatus"
          :env-status="envStatus"
          :runtime-info="runtimeInfo"
          :current-user="currentUser"
          :is-saving="isSavingSettings"
          @save="saveSettings"
        />

        <SettingsGeocodingTab v-else-if="activeTab === 'geocoding'" />

        <SettingsIntegrationsTab
          v-else-if="activeTab === 'integrations'"
          :settings="settings"
          :secret-status="secretStatus"
          :env-status="envStatus"
          :is-saving="isSavingSettings"
          @save="saveSettings"
        />

        <SettingsExportTab v-else-if="activeTab === 'export'" />

        <SettingsDatabaseTab
          v-else-if="activeTab === 'database'"
          :runtime-info="runtimeInfo"
        />
      </main>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  panels: {
    left: { open: true, teleport: true, size: 260 },
    right: false
  }
});

import type {
  DevicesApiResponse,
  EnvStatusState,
  OrganizationDetails,
  RuntimeInfoState,
  SecretStatusState,
  SettingsFormState,
  UserDevice
} from '#shared/types/domain';
import { authClient } from '~/utils/auth-client';

const route = useRoute();
const router = useRouter();
const activityTheme = useActivityTheme();
const { notifySuccess, notifyError } = useAppFeedback();

const session = authClient.useSession();
const currentUser = computed(() => session.value?.data?.user || null);

const EMPTY_ORG_DETAILS: OrganizationDetails = {
  isLoggedIn: false,
  currentUser: null,
  activeOrgId: null,
  activeOrg: null,
  myRole: null,
  organizations: [],
  createdCount: 0,
  maxLimit: 3,
  members: [],
  sentInvitations: [],
  receivedInvitations: []
};

const { data: orgData, refresh: refreshOrgData } = useLazyFetch<OrganizationDetails>('/api/organization/details', {
  key: 'waylog-org-details'
});
const orgDetails = computed<OrganizationDetails>(() => orgData.value || EMPTY_ORG_DETAILS);

const { data: devicesData, refresh: refreshDevices } = useLazyFetch<DevicesApiResponse>('/api/user/devices', {
  key: 'waylog-user-devices'
});
const allFamilyDevices = computed<UserDevice[]>(() => devicesData.value?.allDevices || []);

// 탭 상태 및 URL 쿼리 연동
const validTabs = ['family', 'appearance', 'geocoding', 'relay', 'integrations', 'export', 'database'] as const;
type TabId = typeof validTabs[number];

const activeTab = ref<TabId>(
  validTabs.includes(route.query.tab as TabId) ? (route.query.tab as TabId) : 'family'
);

watch(
  () => route.query.tab,
  (newTab) => {
    if (newTab && validTabs.includes(newTab as TabId)) {
      activeTab.value = newTab as TabId;
    }
  }
);

const setTab = (tabId: TabId) => {
  activeTab.value = tabId;
  router.replace({ query: { ...route.query, tab: tabId } });
};

interface NavItem {
  id: TabId;
  label: string;
  icon: string;
  badge?: string;
  tag?: string;
}

const navGroups = computed<{ title: string; items: NavItem[] }[]>(() => [
  {
    title: '조직 및 계정',
    items: [
      {
        id: 'family',
        label: '조직 & 멤버 관리',
        icon: 'i-lucide-building-2',
        badge: orgDetails.value.organizations?.length ? `${orgDetails.value.organizations.length}개 조직` : undefined
      }
    ]
  },
  {
    title: '환경 설정',
    items: [
      {
        id: 'appearance',
        label: '화면 및 테마',
        icon: 'i-lucide-palette'
      }
    ]
  },
  {
    title: '위치 관리',
    items: [
      {
        id: 'geocoding',
        label: '저장된 위치 & 지오펜스',
        icon: 'i-lucide-navigation'
      }
    ]
  },
  {
    title: '동기화 및 연동',
    items: [
      {
        id: 'relay',
        label: '24시 GPS 수신 설정',
        icon: 'i-lucide-satellite',
        tag: '24h'
      },
      {
        id: 'integrations',
        label: '외부 데이터 연동',
        icon: 'i-lucide-plug'
      }
    ]
  },
  {
    title: '시스템',
    items: [
      {
        id: 'export',
        label: 'MD 내보내기',
        icon: 'i-lucide-download'
      },
      {
        id: 'database',
        label: '데이터베이스 및 백업',
        icon: 'i-lucide-database'
      }
    ]
  }
]);

// 공용 설정 폼 상태
const isSavingSettings = ref(false);

const settings = reactive<SettingsFormState>({
  chrome_enabled: true,
  chrome_path: '',
  kakao_api_key: '',
  expense_webhook_token: '',
  owntracks_ingest_token: '',
  relay_url: '',
  relay_token: '',
  relay_last_synced_at: '',
  relay_last_sync_count: '',
  timeline_storage_key: 'timeline/{userId}/latest.json',
  photo_library_paths: '',
  whatsapp_verify_token: '',
  whatsapp_app_secret: '',
  whatsapp_access_token: '',
  whatsapp_allowed_numbers: '',
  whatsapp_user_map: ''
});

const runtimeInfo = reactive<RuntimeInfoState>({
  isVercel: false,
  isCloudDb: false,
  dbProvider: 'local-libsql',
  dbTargetLabel: './data/lifelog.db',
  s3Configured: false,
  s3Bucket: ''
});

const secretStatus = reactive<SecretStatusState>({
  kakao_api_key: false,
  relay_token: false,
  whatsapp_app_secret: false,
  whatsapp_access_token: false
});

const envStatus = reactive<EnvStatusState>({
  kakao_api_key: false,
  relay_url: false,
  relay_token: false,
  whatsapp_verify_token: false,
  whatsapp_app_secret: false,
  whatsapp_access_token: false,
  whatsapp_allowed_numbers: false,
  whatsapp_user_map: false
});

const { data: initialSettings } = useLazyFetch<{
  settings: Record<string, string>;
  secretStatus?: Partial<SecretStatusState>;
  envStatus?: Partial<EnvStatusState>;
  runtimeInfo?: Partial<RuntimeInfoState>;
}>('/api/settings', {
  key: 'waylog-settings'
});

watch(
  initialSettings,
  (val) => {
    if (!val) return;
    if (val.settings) {
      const s = val.settings;
      settings.chrome_path = s.chrome_path || '';
      settings.chrome_enabled = s.chrome_enabled !== 'false';
      settings.kakao_api_key = '';
      settings.expense_webhook_token = s.expense_webhook_token || '';
      settings.owntracks_ingest_token = s.owntracks_ingest_token || '';
      settings.relay_url = s.relay_url || '';
      settings.relay_token = '';
      settings.relay_last_synced_at = s.relay_last_synced_at || '';
      settings.relay_last_sync_count = s.relay_last_sync_count || '';
      settings.timeline_storage_key = s.timeline_storage_key || 'timeline/{userId}/latest.json';
      settings.photo_library_paths = s.photo_library_paths || '';
      settings.whatsapp_verify_token = s.whatsapp_verify_token || '';
      settings.whatsapp_app_secret = '';
      settings.whatsapp_access_token = '';
      settings.whatsapp_allowed_numbers = s.whatsapp_allowed_numbers || '';
      settings.whatsapp_user_map = s.whatsapp_user_map || '';
      if (s.activity_color) {
        activityTheme.setColor(s.activity_color, false);
      }
    }
    if (val.runtimeInfo) {
      Object.assign(runtimeInfo, val.runtimeInfo);
    }
    if (val.secretStatus) {
      secretStatus.kakao_api_key = Boolean(val.secretStatus.kakao_api_key);
      secretStatus.relay_token = Boolean(val.secretStatus.relay_token);
      secretStatus.whatsapp_app_secret = Boolean(val.secretStatus.whatsapp_app_secret);
      secretStatus.whatsapp_access_token = Boolean(val.secretStatus.whatsapp_access_token);
    }
    if (val.envStatus) {
      envStatus.kakao_api_key = Boolean(val.envStatus.kakao_api_key);
      envStatus.relay_url = Boolean(val.envStatus.relay_url);
      envStatus.relay_token = Boolean(val.envStatus.relay_token);
      envStatus.whatsapp_verify_token = Boolean(val.envStatus.whatsapp_verify_token);
      envStatus.whatsapp_app_secret = Boolean(val.envStatus.whatsapp_app_secret);
      envStatus.whatsapp_access_token = Boolean(val.envStatus.whatsapp_access_token);
      envStatus.whatsapp_allowed_numbers = Boolean(val.envStatus.whatsapp_allowed_numbers);
      envStatus.whatsapp_user_map = Boolean(val.envStatus.whatsapp_user_map);
    }
  },
  { immediate: true }
);

const saveSettings = async () => {
  isSavingSettings.value = true;
  try {
    await $fetch('/api/settings', {
      method: 'POST',
      body: {
        chrome_path: settings.chrome_path,
        chrome_enabled: String(settings.chrome_enabled),
        kakao_api_key: settings.kakao_api_key,
        expense_webhook_token: settings.expense_webhook_token,
        owntracks_ingest_token: settings.owntracks_ingest_token,
        activity_color: activityTheme.selectedColorId.value,
        relay_url: settings.relay_url,
        relay_token: settings.relay_token,
        timeline_storage_key: settings.timeline_storage_key,
        photo_library_paths: settings.photo_library_paths,
        whatsapp_verify_token: settings.whatsapp_verify_token,
        whatsapp_app_secret: settings.whatsapp_app_secret,
        whatsapp_access_token: settings.whatsapp_access_token,
        whatsapp_allowed_numbers: settings.whatsapp_allowed_numbers,
        whatsapp_user_map: settings.whatsapp_user_map
      }
    });
    if (settings.relay_token.trim()) {
      secretStatus.relay_token = true;
      settings.relay_token = '';
    }
    if (settings.kakao_api_key.trim()) {
      secretStatus.kakao_api_key = true;
      settings.kakao_api_key = '';
    }
    if (settings.whatsapp_app_secret.trim()) {
      secretStatus.whatsapp_app_secret = true;
      settings.whatsapp_app_secret = '';
    }
    if (settings.whatsapp_access_token.trim()) {
      secretStatus.whatsapp_access_token = true;
      settings.whatsapp_access_token = '';
    }
    notifySuccess('설정 저장 완료', '설정이 로컬 데이터베이스에 저장되었습니다.');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '알 수 없는 오류';
    notifyError('설정 저장 실패', msg);
  } finally {
    isSavingSettings.value = false;
  }
};
</script>
