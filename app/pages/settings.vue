<template>
  <NuxtLayout name="default">
    <!-- Left 패널: 환경 설정 메뉴 네비게이션 (이중 사이드바 제거) -->
    <template #left>
      <nav class="p-3 space-y-4">
        <div class="px-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
          <p class="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <UIcon name="i-lucide-settings-2" class="text-primary-500 text-sm" />
            <span>환경 설정 메뉴</span>
          </p>
        </div>

        <div v-for="group in navGroups" :key="group.title" class="space-y-1">
          <h3 class="px-2 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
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
                  ? 'bg-white dark:bg-slate-900 text-primary-600 dark:text-primary-400 font-bold shadow-xs border border-slate-200/80 dark:border-slate-800'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
              ]"
            >
              <div class="flex items-center gap-2.5 truncate">
                <UIcon :name="item.icon" :class="activeTab === item.id ? 'text-primary-500' : 'text-slate-400'" class="text-base shrink-0" />
                <span class="truncate">{{ item.label }}</span>
              </div>
              <span
                v-if="item.badge"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary-100 dark:bg-primary-950 text-primary-600 dark:text-primary-400 shrink-0"
              >
                {{ item.badge }}
              </span>
              <span
                v-else-if="item.tag"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 shrink-0"
              >
                {{ item.tag }}
              </span>
            </button>
          </div>
        </div>
      </nav>
    </template>

    <!-- Main 영역: 페이지 헤더 + 선택된 설정 컨텐츠 -->
    <div class="max-w-5xl mx-auto p-3 sm:p-5 lg:p-6 space-y-6">
      <!-- 상단 페이지 헤더 -->
      <div class="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 class="text-xl sm:text-2xl font-bold flex items-center gap-2.5 text-slate-800 dark:text-slate-100">
            <UIcon name="i-lucide-settings-2" class="text-primary-500" />
            <span>환경 설정 (Settings)</span>
          </h1>
          <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
            가족 계정 및 OwnTracks 기기, 24시 GPS 수집기, 주소 매핑 및 로컬 데이터베이스를 관리합니다.
          </p>
        </div>

        <UButton
          color="primary"
          icon="i-lucide-check"
          :loading="isSavingSettings"
          @click="saveSettings"
        >
          설정 저장
        </UButton>
      </div>

      <!-- 모바일 가로 스크롤 탭 바 -->
      <div class="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        <button
          v-for="item in allNavItems"
          :key="item.id"
          type="button"
          @click="setTab(item.id)"
          :class="[
            'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-colors cursor-pointer',
            activeTab === item.id
              ? 'bg-primary-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
          ]"
        >
          <UIcon :name="item.icon" class="text-xs" />
          <span>{{ item.label }}</span>
        </button>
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

        <SettingsAppearanceTab v-else-if="activeTab === 'appearance'" />

        <SettingsRelayTab
          v-else-if="activeTab === 'relay'"
          :settings="settings"
          :secret-status="secretStatus"
          :env-status="envStatus"
        />

        <SettingsGeocodingTab v-else-if="activeTab === 'geocoding'" />

        <SettingsIntegrationsTab
          v-else-if="activeTab === 'integrations'"
          :settings="settings"
          :secret-status="secretStatus"
          :env-status="envStatus"
        />

        <SettingsDatabaseTab
          v-else-if="activeTab === 'database'"
          :runtime-info="runtimeInfo"
        />
      </main>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
definePageMeta({
  layout: false
});

usePagePanels({ left: true, right: false });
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

const { data: orgData, refresh: refreshOrgData } = await useFetch<OrganizationDetails>('/api/organization/details');
const orgDetails = computed<OrganizationDetails>(() => orgData.value || EMPTY_ORG_DETAILS);

const { data: devicesData, refresh: refreshDevices } = await useFetch<DevicesApiResponse>('/api/user/devices');
const allFamilyDevices = computed<UserDevice[]>(() => devicesData.value?.allDevices || []);

// 탭 상태 및 URL 쿼리 연동
const validTabs = ['family', 'appearance', 'relay', 'geocoding', 'integrations', 'database'] as const;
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
    title: '위치 및 동기화',
    items: [
      {
        id: 'relay',
        label: '24시 GPS 수집 & 동기화',
        icon: 'i-lucide-satellite',
        tag: '24h'
      },
      {
        id: 'geocoding',
        label: '저장된 위치 & 지오펜스',
        icon: 'i-lucide-navigation'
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
        id: 'database',
        label: '데이터베이스 및 백업',
        icon: 'i-lucide-database'
      }
    ]
  }
]);

const allNavItems = computed(() => navGroups.value.flatMap(g => g.items));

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

const { data: initialSettings } = await useFetch<{
  settings: Record<string, string>;
  secretStatus?: Partial<SecretStatusState>;
  envStatus?: Partial<EnvStatusState>;
  runtimeInfo?: Partial<RuntimeInfoState>;
}>('/api/settings');

if (initialSettings.value?.settings) {
  const s = initialSettings.value.settings;
  settings.chrome_path = s.chrome_path || '';
  settings.chrome_enabled = s.chrome_enabled !== 'false';
  settings.kakao_api_key = '';
  settings.expense_webhook_token = s.expense_webhook_token || '';
  settings.owntracks_ingest_token = s.owntracks_ingest_token || '';
  settings.relay_url = s.relay_url || '';
  settings.relay_token = '';
  settings.relay_last_synced_at = s.relay_last_synced_at || '';
  settings.relay_last_sync_count = s.relay_last_sync_count || '';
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
if (initialSettings.value?.runtimeInfo) {
  Object.assign(runtimeInfo, initialSettings.value.runtimeInfo);
}
if (initialSettings.value?.secretStatus) {
  secretStatus.kakao_api_key = Boolean(initialSettings.value.secretStatus.kakao_api_key);
  secretStatus.relay_token = Boolean(initialSettings.value.secretStatus.relay_token);
  secretStatus.whatsapp_app_secret = Boolean(initialSettings.value.secretStatus.whatsapp_app_secret);
  secretStatus.whatsapp_access_token = Boolean(initialSettings.value.secretStatus.whatsapp_access_token);
}
if (initialSettings.value?.envStatus) {
  envStatus.kakao_api_key = Boolean(initialSettings.value.envStatus.kakao_api_key);
  envStatus.relay_url = Boolean(initialSettings.value.envStatus.relay_url);
  envStatus.relay_token = Boolean(initialSettings.value.envStatus.relay_token);
  envStatus.whatsapp_verify_token = Boolean(initialSettings.value.envStatus.whatsapp_verify_token);
  envStatus.whatsapp_app_secret = Boolean(initialSettings.value.envStatus.whatsapp_app_secret);
  envStatus.whatsapp_access_token = Boolean(initialSettings.value.envStatus.whatsapp_access_token);
  envStatus.whatsapp_allowed_numbers = Boolean(initialSettings.value.envStatus.whatsapp_allowed_numbers);
  envStatus.whatsapp_user_map = Boolean(initialSettings.value.envStatus.whatsapp_user_map);
}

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
