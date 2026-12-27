<template>
  <div class="max-w-5xl mx-auto p-3 lg:p-6 space-y-6">
    <!-- Left 패널: 환경 설정 메뉴 네비게이션 (nuxtbase v1.2.3 AppPanelTeleport 사용) -->
    <AppPanelTeleport to="left">
      <nav class="p-3 space-y-3">
        <div class="px-2 pb-2 border-b border-default/80">
          <GIconText
            as="h2"
            icon="i-lucide-settings-2"
            icon-class="text-primary"
            class="text-xs font-bold text-highlighted"
          >
            {{ $t('settings.nav.menuTitle') }}
          </GIconText>
        </div>

        <UNavigationMenu
          orientation="vertical"
          :items="navMenuItems"
          :ui="{ label: 'text-[11px] font-bold text-dimmed uppercase tracking-wider', link: 'text-xs' }"
        />
      </nav>
    </AppPanelTeleport>

    <!-- 모바일 설정 하위 메뉴 선택 -->
    <div class="lg:hidden flex items-center gap-2 pb-3 border-b border-default">
      <GIconText
        icon="i-lucide-settings-2"
        icon-class="text-primary"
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
        <GBlockOrganization
          :tooltip="$t('settings.organization.description')"
          variant="plain"
          :ui="{ title: 'text-xl' }"
        />
      </div>

      <SettingsAppearanceSection
        v-else-if="activeSection === 'appearance'"
      />

      <SettingsFavoritePlacesSection
        v-else-if="activeSection === 'places'"
        @go-to-geocoding="setSection('geocoding')"
      />

      <SettingsLocationSyncSection
        v-else-if="activeSection === 'locationSync'"
        :runtime-info="runtimeInfo"
      />

      <SettingsStorageSection v-else-if="activeSection === 'storage'" />

      <SettingsGsyncAdminSection v-else-if="activeSection === 'gsync' && isAdmin" />

      <SettingsGeocodingSection v-else-if="activeSection === 'geocoding'" />

      <SettingsPhotosSection v-else-if="activeSection === 'photos'" />

      <SettingsExportApiSection v-else-if="activeSection === 'exportApi'" />

      <SettingsPlacesImportSection v-else-if="activeSection === 'placesImport'" />

      <SettingsDatabaseSection
        v-else-if="activeSection === 'database'"
        :runtime-info="runtimeInfo"
      />
    </main>
  </div>
</template>

<script setup lang="ts">
import type { NavigationMenuItem, SelectItem } from '@nuxt/ui'
import type { RuntimeInfoState } from '#shared/types/domain'

definePageMeta({
  auth: true,
  panels: {
    left: { open: true, teleport: true, size: 260 },
    right: false
  }
})

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const notify = useNotify()

const { user: currentUser } = useAuth()
const org = useOrganization()

onMounted(() => {
  if (!org.loaded.value) org.refresh().catch(err => notify.fromError(err))
})

// 설정 섹션 상태 및 URL 쿼리 연동 (?tab= 호환 유지, legacy ?tab=devices|relay는 storage로 안내)
const validSections = ['family', 'appearance', 'storage', 'photos', 'locationSync', 'geocoding', 'places', 'placesImport', 'gsync', 'database', 'exportApi'] as const
type SectionId = typeof validSections[number]

const ADMIN_ONLY_SECTIONS = new Set<SectionId>(['gsync'])

const resolveSectionId = (raw: unknown): SectionId | null => {
  if (raw === 'export') return 'database'
  // 예전 주소: 외부 데이터 연동 → 사진 연동, 동기화 웹훅 · 기기 등록 · 중계기 → 개인 저장소
  if (raw === 'integrations') return 'photos'
  if (raw === 'syncWebhook' || raw === 'devices' || raw === 'relay') return 'storage'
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
  if (sectionId === 'photos' && !canUpload.value) {
    activeSection.value = 'storage'
    router.replace({ query: { ...route.query, tab: 'storage' } })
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
  /** 개인 저장소를 등록해야 보임 (읽기 전용이면 비활성화) */
  requiresStorage?: boolean
  /** 쓰기 가능한 저장소에서만 활성화 */
  requiresWritableStorage?: boolean
}

const rawNavGroups = computed<{ title: string, items: NavItem[] }[]>(() => [
  {
    title: t('settings.nav.groups.general'),
    items: [
      {
        id: 'family',
        label: t('settings.nav.items.family'),
        icon: 'i-lucide-building-2',
        badge: org.organizations.value.length
          ? t('settings.nav.orgCountBadge', { count: org.organizations.value.length })
          : undefined
      },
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
        id: 'storage',
        label: t('settings.nav.items.storage'),
        icon: 'i-lucide-hard-drive'
      },
      {
        id: 'photos',
        label: t('settings.nav.items.photos'),
        icon: 'i-lucide-images',
        requiresStorage: true,
        requiresWritableStorage: true
      },
      {
        id: 'locationSync',
        label: t('settings.nav.items.locationSync'),
        icon: 'i-lucide-refresh-cw'
      }
    ]
  },
  {
    title: t('settings.nav.groups.map'),
    items: [
      {
        id: 'geocoding',
        label: t('settings.nav.items.geocoding'),
        icon: 'i-lucide-navigation'
      },
      {
        id: 'places',
        label: t('settings.nav.items.places'),
        icon: 'i-lucide-map-pin'
      },
      {
        id: 'placesImport',
        label: t('settings.nav.items.placesImport'),
        icon: 'i-lucide-map-pin-plus'
      }
    ]
  },
  {
    title: t('settings.nav.groups.system'),
    items: [
      {
        id: 'gsync',
        label: t('settings.nav.items.gsync'),
        icon: 'i-lucide-link',
        adminOnly: true
      },
      {
        id: 'database',
        label: t('settings.nav.items.database'),
        icon: 'i-lucide-database'
      },
      {
        id: 'exportApi',
        label: t('settings.nav.items.exportApi'),
        icon: 'i-lucide-share-2'
      }
    ]
  }
])

// 개인 저장소 상태: 저장소가 없으면 사진 연동 메뉴를 숨기고, 읽기 전용이면 비활성화
const { mode: storageMode, canUpload } = useUserStorage()

const isItemDisabled = (item: NavItem) => Boolean(item.requiresWritableStorage && !canUpload.value)

watch([() => storageMode.value, canUpload, activeSection], ([mode, writable, section]) => {
  if (section === 'photos' && mode !== 'none' && !writable) {
    setSection('storage')
  }
}, { immediate: true })

const navGroups = computed(() =>
  rawNavGroups.value
    .map(group => ({
      ...group,
      items: group.items.filter(item =>
        (!item.adminOnly || isAdmin.value)
        && (!item.requiresStorage || storageMode.value !== 'none' || activeSection.value === item.id))
    }))
    .filter(group => group.items.length > 0)
)

// 좌측 패널 메뉴 (그룹마다 라벨 + 항목, 그룹 사이는 구분선)
const navMenuItems = computed<NavigationMenuItem[][]>(() =>
  navGroups.value.map(group => [
    { type: 'label' as const, label: group.title },
    ...group.items.map(item => ({
      label: item.label,
      icon: item.icon,
      badge: item.badge || item.tag || undefined,
      active: activeSection.value === item.id,
      disabled: isItemDisabled(item),
      onSelect: () => setSection(item.id)
    }))
  ])
)

const sectionSelectItems = computed<SelectItem[][]>(() =>
  navGroups.value.map(group => [
    { type: 'label' as const, label: group.title },
    ...group.items.map(item => ({
      value: item.id,
      label: item.label,
      icon: item.icon,
      disabled: isItemDisabled(item)
    }))
  ])
)

const runtimeInfo = reactive<RuntimeInfoState>({
  isVercel: false,
  isCloudDb: false,
  dbProvider: 'local-libsql',
  dbTargetLabel: './data/lifelog.db',
  s3Configured: false,
  s3Bucket: ''
})

const { data: initialSettings } = useLazyFetch<{
  isAdmin?: boolean
  runtimeInfo?: Partial<RuntimeInfoState>
}>('/api/settings', {
  key: 'waylog-settings'
})

const isAdmin = computed(() => {
  if (typeof initialSettings.value?.isAdmin === 'boolean') {
    return initialSettings.value.isAdmin
  }
  const userAdminYn = currentUser.value?.admin_yn as string | null | undefined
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
    if (val?.runtimeInfo) {
      Object.assign(runtimeInfo, val.runtimeInfo)
    }
  },
  { immediate: true }
)
</script>
