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

      <SettingsStorageSection v-else-if="activeSection === 'storage'" />

      <SettingsExportApiSection v-else-if="activeSection === 'exportApi'" />

      <SettingsPlacesSection v-else-if="activeSection === 'places'" />
    </main>
  </div>
</template>

<script setup lang="ts">
import type { NavigationMenuItem, SelectItem } from '@nuxt/ui'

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

const org = useOrganization()

onMounted(() => {
  if (!org.loaded.value) org.refresh().catch(err => notify.fromError(err))
})

// 설정 섹션 상태 및 URL 쿼리 연동
const validSections = ['family', 'appearance', 'storage', 'exportApi', 'places'] as const
type SectionId = typeof validSections[number]

/** 예전 메뉴의 주소 → 지금 화면 */
const movedSections: Record<string, SectionId> = {
  geocoding: 'places',
  placesImport: 'places',
  photos: 'storage',
  integrations: 'storage',
  locationSync: 'storage',
  database: 'storage',
  export: 'storage',
  syncWebhook: 'storage',
  devices: 'storage',
  relay: 'storage'
}

const resolveSectionId = (raw: unknown): SectionId | null =>
  validSections.includes(raw as SectionId) ? raw as SectionId : movedSections[String(raw)] ?? null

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
  activeSection.value = sectionId
  router.replace({ query: { ...route.query, tab: sectionId } })
}

interface NavItem {
  id: SectionId
  label: string
  icon: string
  badge?: string
}

const navGroups = computed<{ title: string, items: NavItem[] }[]>(() => [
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
        id: 'exportApi',
        label: t('settings.nav.items.exportApi'),
        icon: 'i-lucide-share-2'
      }
    ]
  },
  {
    title: t('settings.nav.groups.map'),
    items: [
      {
        id: 'places',
        label: t('settings.nav.items.places'),
        icon: 'i-lucide-map-pin'
      }
    ]
  }
])

// 좌측 패널 메뉴 (그룹마다 라벨 + 항목, 그룹 사이는 구분선)
const navMenuItems = computed<NavigationMenuItem[][]>(() =>
  navGroups.value.map(group => [
    { type: 'label' as const, label: group.title },
    ...group.items.map(item => ({
      label: item.label,
      icon: item.icon,
      badge: item.badge,
      active: activeSection.value === item.id,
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
      icon: item.icon
    }))
  ])
)
</script>
