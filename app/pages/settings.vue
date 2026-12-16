<template>
  <div class="max-w-5xl mx-auto p-3 lg:p-6 space-y-6">
    <!-- Left 패널: 환경 설정 메뉴 네비게이션 (nuxtbase v1.2.3 AppPanelTeleport 사용) -->
    <AppPanelTeleport to="left">
      <nav class="p-3 space-y-4">
        <div class="px-2 pb-2 border-b border-default/80">
          <GIconText
            as="h2"
            icon="i-lucide-settings-2"
            icon-class="text-primary-500"
            class="text-xs font-bold text-highlighted"
          >
            {{ $t('settings.nav.menuTitle') }}
          </GIconText>
        </div>

        <div v-for="group in navGroups" :key="group.title" class="space-y-1">
          <h3 class="px-2 text-[11px] font-bold text-dimmed uppercase tracking-wider">
            {{ group.title }}
          </h3>
          <div class="space-y-0.5">
            <UButton
              v-for="item in group.items"
              :key="item.id"
              variant="ghost"
              color="neutral"
              block
              :class="[
                'justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-all text-left',
                activeSection === item.id
                  ? 'bg-default hover:bg-default text-primary-700 dark:text-primary-400 font-bold shadow-xs border border-default/80'
                  : 'text-toned hover:bg-default/60 hover:text-highlighted'
              ]"
              @click="setSection(item.id)"
            >
              <GIconText
                :icon="item.icon"
                :label="item.label"
                :icon-class="activeSection === item.id ? 'text-primary-500 size-4' : 'text-muted size-4'"
                class="gap-2.5"
              />
              <UBadge
                v-if="item.badge"
                color="primary"
                variant="subtle"
                size="xs"
                class="rounded-full shrink-0"
              >
                {{ item.badge }}
              </UBadge>
              <UBadge
                v-else-if="item.tag"
                color="primary"
                variant="subtle"
                size="xs"
                class="shrink-0"
              >
                {{ item.tag }}
              </UBadge>
            </UButton>
          </div>
        </div>
      </nav>
    </AppPanelTeleport>

    <!-- 모바일 설정 하위 메뉴 선택 -->
    <div class="lg:hidden flex items-center gap-2 pb-3 border-b border-default">
      <GIconText
        icon="i-lucide-settings-2"
        icon-class="text-primary-500"
        class="text-xs font-bold text-default shrink-0"
      >
        {{ $t('settings.nav.mobileMenuLabel') }}
      </GIconText>
      <USelect
        :model-value="activeSection"
        :items="sectionSelectItems"
        size="sm"
        :aria-label="$t('settings.nav.mobileSelectAria')"
        class="flex-1 min-w-0"
        @update:model-value="(val) => setSection(String(val) as SectionId)"
      />
    </div>

    <!-- 메인 설정 컨텐츠 영역 -->
    <main class="w-full space-y-6">
      <div v-if="activeSection === 'family'" class="space-y-6">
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
          :owntracks-ingest-token="settings.owntracks_ingest_token"
          :all-family-devices="allFamilyDevices"
          readonly
          @refresh-devices="refreshDevices"
          @manage-devices="setSection('devices')"
        />
      </div>

      <SettingsAppearanceSection
        v-else-if="activeSection === 'appearance'"
        v-model:device-color="deviceColor"
        :is-saving="isSavingSettings"
        @save="saveSettings"
      />

      <SettingsDevicesSection
        v-else-if="activeSection === 'devices'"
        :active-org-id="orgDetails.activeOrgId"
        :relay-url="settings.relay_url"
        :owntracks-ingest-token="settings.owntracks_ingest_token"
        :default-device-color="deviceColor"
        :current-user="currentUser"
        :my-devices="myFamilyDevices"
        :all-family-devices="allFamilyDevices"
        :auto-open-qr-trigger="qrApplyTrigger"
        @refresh-devices="refreshDevices"
        @refresh-org="refreshOrgData"
        @manage-places="setSection('places')"
      />

      <SettingsFavoritePlacesSection
        v-else-if="activeSection === 'places'"
        @go-to-devices="applyPlacesToDeviceQr"
        @go-to-geocoding="setSection('geocoding')"
      />

      <SettingsLocationSyncSection
        v-else-if="activeSection === 'locationSync'"
        :settings="settings"
        :runtime-info="runtimeInfo"
        :current-user="currentUser"
        :is-saving="isSavingSettings"
        @save="saveSettings"
      />

      <SettingsRelaySection
        v-else-if="activeSection === 'relay' && isAdmin"
        :settings="settings"
        :secret-status="secretStatus"
        :env-status="envStatus"
        :is-saving="isSavingSettings"
        @save="saveSettings"
      />

      <SettingsWhatsAppAdminSection
        v-else-if="activeSection === 'whatsappAdmin' && isAdmin"
        :settings="settings"
        :secret-status="secretStatus"
        :env-status="envStatus"
        :is-saving="isSavingSettings"
        @save="saveSettings"
      />

      <SettingsGeocodingSection v-else-if="activeSection === 'geocoding'" />

      <SettingsIntegrationsSection
        v-else-if="activeSection === 'integrations'"
        :settings="settings"
        :secret-status="secretStatus"
        :env-status="envStatus"
        :runtime-info="runtimeInfo"
        :is-saving="isSavingSettings"
        :is-admin="isAdmin"
        @save="saveSettings"
        @go-to-whatsapp-admin="setSection('whatsappAdmin')"
      />

      <SettingsDatabaseSection
        v-else-if="activeSection === 'database'"
        :runtime-info="runtimeInfo"
      />
    </main>
  </div>
</template>

<script setup lang="ts">
import type { SelectItem } from '@nuxt/ui'
import type {
  DevicesApiResponse,
  EnvStatusState,
  OrganizationDetails,
  RuntimeInfoState,
  SecretStatusState,
  SettingsFormState,
  UserDevice
} from '#shared/types/domain'
import { authClient } from '~/utils/auth-client'

definePageMeta({
  panels: {
    left: { open: true, teleport: true, size: 260 },
    right: false
  }
})

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const activityTheme = useActivityTheme()
const notify = useNotify()

const session = authClient.useSession()
const currentUser = computed(() => session.value?.data?.user || null)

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
}

const { data: orgData, refresh: refreshOrgData } = useLazyFetch<OrganizationDetails>('/api/organization/details', {
  key: 'waylog-org-details'
})
const orgDetails = computed<OrganizationDetails>(() => orgData.value || EMPTY_ORG_DETAILS)

const { data: devicesData, refresh: refreshDevices } = useLazyFetch<DevicesApiResponse>('/api/user/devices', {
  key: 'waylog-user-devices'
})
const myFamilyDevices = computed<UserDevice[]>(() => devicesData.value?.myDevices || [])
const allFamilyDevices = computed<UserDevice[]>(() => devicesData.value?.allDevices || [])
const deviceColor = ref('#4f46e5')
const qrApplyTrigger = ref(0)

const applyPlacesToDeviceQr = () => {
  qrApplyTrigger.value++
  setSection('devices')
}

watch(
  () => devicesData.value?.myDevices,
  (myDevices) => {
    const firstColor = myDevices?.find(d => d.color)?.color
    if (firstColor) {
      deviceColor.value = firstColor
      activityTheme.setColor(firstColor, false)
    }
  },
  { immediate: true }
)

// 설정 섹션 상태 및 URL 쿼리 연동 (?tab= 호환 유지, legacy ?tab=export는 database로 안내)
const validSections = ['family', 'appearance', 'devices', 'places', 'locationSync', 'integrations', 'relay', 'whatsappAdmin', 'geocoding', 'database'] as const
type SectionId = typeof validSections[number]

const ADMIN_ONLY_SECTIONS = new Set<SectionId>(['relay', 'whatsappAdmin'])

const resolveSectionId = (raw: unknown): SectionId | null => {
  if (raw === 'export') return 'database'
  return validSections.includes(raw as SectionId) ? (raw as SectionId) : null
}

const activeSection = ref<SectionId>(resolveSectionId(route.query.tab) || 'family')

watch(
  () => route.query.tab,
  (newSection) => {
    const resolved = resolveSectionId(newSection)
    if (resolved) {
      activeSection.value = resolved
    }
  }
)

const setSection = (sectionId: SectionId) => {
  if (ADMIN_ONLY_SECTIONS.has(sectionId) && !isAdmin.value) {
    activeSection.value = 'locationSync'
    router.replace({ query: { ...route.query, tab: 'locationSync' } })
    return
  }
  activeSection.value = sectionId
  router.replace({ query: { ...route.query, tab: sectionId } })
}

interface NavItem {
  id: SectionId
  label: string
  icon: string
  badge?: string
  tag?: string
  adminOnly?: boolean
}

const rawNavGroups = computed<{ title: string, items: NavItem[] }[]>(() => [
  {
    title: t('settings.nav.groups.organization'),
    items: [
      {
        id: 'family',
        label: t('settings.nav.items.family'),
        icon: 'i-lucide-building-2',
        badge: orgDetails.value.organizations?.length
          ? t('settings.nav.orgCountBadge', { count: orgDetails.value.organizations.length })
          : undefined
      }
    ]
  },
  {
    title: t('settings.nav.groups.preferences'),
    items: [
      {
        id: 'appearance',
        label: t('settings.nav.items.appearance'),
        icon: 'i-lucide-palette'
      }
    ]
  },
  {
    title: t('settings.nav.groups.sync'),
    items: [
      {
        id: 'devices',
        label: t('settings.nav.items.devices'),
        icon: 'i-lucide-smartphone'
      },
      {
        id: 'places',
        label: t('settings.nav.items.places'),
        icon: 'i-lucide-map-pin'
      },
      {
        id: 'locationSync',
        label: t('settings.nav.items.locationSync'),
        icon: 'i-lucide-refresh-cw'
      },
      {
        id: 'integrations',
        label: t('settings.nav.items.integrations'),
        icon: 'i-lucide-plug'
      }
    ]
  },
  {
    title: t('settings.nav.groups.system'),
    items: [
      {
        id: 'relay',
        label: t('settings.nav.items.relay'),
        icon: 'i-lucide-satellite',
        tag: t('settings.nav.tags.alwaysOn'),
        adminOnly: true
      },
      {
        id: 'whatsappAdmin',
        label: t('settings.nav.items.whatsappAdmin'),
        icon: 'i-lucide-message-circle',
        adminOnly: true
      },
      {
        id: 'geocoding',
        label: t('settings.nav.items.geocoding'),
        icon: 'i-lucide-navigation'
      },
      {
        id: 'database',
        label: t('settings.nav.items.database'),
        icon: 'i-lucide-database'
      }
    ]
  }
])

const navGroups = computed(() =>
  rawNavGroups.value
    .map(group => ({
      ...group,
      items: group.items.filter(item => !item.adminOnly || isAdmin.value)
    }))
    .filter(group => group.items.length > 0)
)

const sectionSelectItems = computed<SelectItem[][]>(() =>
  navGroups.value.map(group => [
    { type: 'label' as const, label: group.title },
    ...group.items.map(item => ({
      value: item.id,
      label: item.label,
      icon: item.icon
    }))
  ])
)

// 공용 설정 폼 상태
const isSavingSettings = ref(false)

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
  whatsapp_user_map: '',
  whatsapp_business_number: '',
  telegram_bot_token: '',
  telegram_bot_username: '',
  telegram_webhook_secret: ''
})

const runtimeInfo = reactive<RuntimeInfoState>({
  isVercel: false,
  isCloudDb: false,
  dbProvider: 'local-libsql',
  dbTargetLabel: './data/lifelog.db',
  s3Configured: false,
  s3Bucket: ''
})

const secretStatus = reactive<SecretStatusState>({
  kakao_api_key: false,
  relay_token: false,
  whatsapp_app_secret: false,
  whatsapp_access_token: false,
  telegram_bot_token: false
})

const envStatus = reactive<EnvStatusState>({
  kakao_api_key: false,
  relay_url: false,
  relay_token: false,
  whatsapp_verify_token: false,
  whatsapp_app_secret: false,
  whatsapp_access_token: false,
  whatsapp_allowed_numbers: false,
  whatsapp_user_map: false,
  whatsapp_business_number: false,
  telegram_bot_token: false,
  telegram_bot_username: false,
  telegram_webhook_secret: false
})

const { data: initialSettings } = useLazyFetch<{
  settings: Record<string, string>
  isAdmin?: boolean
  secretStatus?: Partial<SecretStatusState>
  envStatus?: Partial<EnvStatusState>
  runtimeInfo?: Partial<RuntimeInfoState>
}>('/api/settings', {
  key: 'waylog-settings'
})

const isAdmin = computed(() => {
  if (typeof initialSettings.value?.isAdmin === 'boolean') {
    return initialSettings.value.isAdmin
  }
  const userAdminYn = (currentUser.value as { admin_yn?: string | null } | null)?.admin_yn
  return userAdminYn?.toUpperCase() === 'Y'
})

watch(
  [() => initialSettings.value, isAdmin, activeSection],
  ([loaded, admin, section]) => {
    if (loaded && !admin && ADMIN_ONLY_SECTIONS.has(section)) {
      setSection('locationSync')
    }
  },
  { immediate: true }
)

watch(
  initialSettings,
  (val) => {
    if (!val) return
    if (val.settings) {
      const s = val.settings
      settings.chrome_path = s.chrome_path || ''
      settings.chrome_enabled = s.chrome_enabled !== 'false'
      settings.kakao_api_key = ''
      settings.expense_webhook_token = s.expense_webhook_token || ''
      settings.owntracks_ingest_token = s.owntracks_ingest_token || ''
      settings.relay_url = s.relay_url || ''
      settings.relay_token = ''
      settings.relay_last_synced_at = s.relay_last_synced_at || ''
      settings.relay_last_sync_count = s.relay_last_sync_count || ''
      settings.timeline_storage_key = s.timeline_storage_key || 'timeline/{userId}/latest.json'
      settings.photo_library_paths = s.photo_library_paths || ''
      settings.whatsapp_verify_token = s.whatsapp_verify_token || ''
      settings.whatsapp_app_secret = ''
      settings.whatsapp_access_token = ''
      settings.whatsapp_allowed_numbers = s.whatsapp_allowed_numbers || ''
      settings.whatsapp_user_map = s.whatsapp_user_map || ''
      settings.whatsapp_business_number = s.whatsapp_business_number || ''
      settings.telegram_bot_token = ''
      settings.telegram_bot_username = s.telegram_bot_username || ''
      settings.telegram_webhook_secret = s.telegram_webhook_secret || ''
      if (s.activity_color) {
        activityTheme.setColor(s.activity_color, false)
        deviceColor.value = activityTheme.currentColor.value.color
      } else if (s.device_color) {
        deviceColor.value = s.device_color
        activityTheme.setColor(s.device_color, false)
      }
    }
    if (val.runtimeInfo) {
      Object.assign(runtimeInfo, val.runtimeInfo)
    }
    if (val.secretStatus) {
      secretStatus.kakao_api_key = Boolean(val.secretStatus.kakao_api_key)
      secretStatus.relay_token = Boolean(val.secretStatus.relay_token)
      secretStatus.whatsapp_app_secret = Boolean(val.secretStatus.whatsapp_app_secret)
      secretStatus.whatsapp_access_token = Boolean(val.secretStatus.whatsapp_access_token)
      secretStatus.telegram_bot_token = Boolean(val.secretStatus.telegram_bot_token)
    }
    if (val.envStatus) {
      envStatus.kakao_api_key = Boolean(val.envStatus.kakao_api_key)
      envStatus.relay_url = Boolean(val.envStatus.relay_url)
      envStatus.relay_token = Boolean(val.envStatus.relay_token)
      envStatus.whatsapp_verify_token = Boolean(val.envStatus.whatsapp_verify_token)
      envStatus.whatsapp_app_secret = Boolean(val.envStatus.whatsapp_app_secret)
      envStatus.whatsapp_access_token = Boolean(val.envStatus.whatsapp_access_token)
      envStatus.whatsapp_allowed_numbers = Boolean(val.envStatus.whatsapp_allowed_numbers)
      envStatus.whatsapp_user_map = Boolean(val.envStatus.whatsapp_user_map)
      envStatus.whatsapp_business_number = Boolean(val.envStatus.whatsapp_business_number)
      envStatus.telegram_bot_token = Boolean(val.envStatus.telegram_bot_token)
      envStatus.telegram_bot_username = Boolean(val.envStatus.telegram_bot_username)
      envStatus.telegram_webhook_secret = Boolean(val.envStatus.telegram_webhook_secret)
    }
  },
  { immediate: true }
)

const saveSettings = async () => {
  isSavingSettings.value = true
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
        device_color: activityTheme.currentColor.value.color,
        relay_url: settings.relay_url,
        relay_token: settings.relay_token,
        timeline_storage_key: settings.timeline_storage_key,
        photo_library_paths: settings.photo_library_paths,
        whatsapp_verify_token: settings.whatsapp_verify_token,
        whatsapp_app_secret: settings.whatsapp_app_secret,
        whatsapp_access_token: settings.whatsapp_access_token,
        whatsapp_allowed_numbers: settings.whatsapp_allowed_numbers,
        whatsapp_user_map: settings.whatsapp_user_map,
        whatsapp_business_number: settings.whatsapp_business_number,
        telegram_bot_token: settings.telegram_bot_token,
        telegram_bot_username: settings.telegram_bot_username,
        telegram_webhook_secret: settings.telegram_webhook_secret
      }
    })
    if (settings.relay_token.trim()) {
      secretStatus.relay_token = true
      settings.relay_token = ''
    }
    if (settings.kakao_api_key.trim()) {
      secretStatus.kakao_api_key = true
      settings.kakao_api_key = ''
    }
    if (settings.whatsapp_app_secret.trim()) {
      secretStatus.whatsapp_app_secret = true
      settings.whatsapp_app_secret = ''
    }
    if (settings.telegram_bot_token.trim()) {
      secretStatus.telegram_bot_token = true
      settings.telegram_bot_token = ''
    }
    if (settings.whatsapp_access_token.trim()) {
      secretStatus.whatsapp_access_token = true
      settings.whatsapp_access_token = ''
    }
    await Promise.all([refreshDevices(), refreshNuxtData('waylog-user-whatsapp')])
    notify.success(t('settings.page.saveSuccessTitle'), t('settings.page.saveSuccessDesc'))
  } catch (err: unknown) {
    notify.fromError(err, t('settings.page.saveFailedTitle'))
  } finally {
    isSavingSettings.value = false
  }
}
</script>
