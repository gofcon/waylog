<script setup lang="ts">
const appConfig = useAppConfig()
const year = new Date().getFullYear()
const route = useRoute()

// 모바일 네비게이션 드로어 상태 (AppHeader 와 공유)
const mobileMenuOpen = useState('app-mobile-menu-open', () => false)

// 현재 페이지의 패널 컨트롤러 표시 여부 (AppHeader 와 동일 기준)
const showControllers = computed(() => {
  const layout = route.meta.layout
  if (layout === false) return false
  return !appConfig.header.noControllerLayouts.includes(String(layout ?? 'default'))
})

const page = usePagePanels()
const {
  leftOpen,
  rightOpen,
  leftVisible,
  rightVisible,
  toggleLeft,
  toggleRight
} = useAppPanels()

// 모바일에서 오버레이(좌/우 슬라이드오버, 메뉴 드로어)가 겹치지 않도록 상호 배타 토글
const handleToggleLeft = () => {
  mobileMenuOpen.value = false
  rightOpen.value = false
  toggleLeft()
}

const handleToggleRight = () => {
  mobileMenuOpen.value = false
  leftOpen.value = false
  toggleRight()
}

const handleToggleMenu = () => {
  leftOpen.value = false
  rightOpen.value = false
  mobileMenuOpen.value = !mobileMenuOpen.value
}
</script>

<template>
  <div>
    <!-- 데스크톱(lg 이상): 기존 저작권 풋터 유지 -->
    <UFooter
      class="hidden lg:block"
      :ui="{ root: 'border-t border-default', container: 'py-4 lg:py-4' }"
    >
      <template #left>
        <p class="text-sm text-muted">
          © {{ year }} {{ appConfig.footer.copyright }}. All rights reserved.
        </p>
      </template>

      <template #right>
        <slot name="right" />
      </template>
    </UFooter>

    <!-- 모바일(< lg): 헤더와 동일한 gof-header 배경 + 좌/우 패널 컨트롤 버튼 및 중앙 햄버거 메뉴 바 -->
    <footer
      class="gof-header lg:hidden border-t border-default bg-default px-4 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
      aria-label="모바일 패널 및 메뉴 컨트롤"
    >
      <div class="flex items-center justify-between gap-2">
        <!-- 좌측 패널 컨트롤 버튼 -->
        <div class="flex flex-1 items-center justify-start">
          <UButton
            v-if="showControllers && page.enabled('left')"
            color="primary"
            variant="solid"
            size="sm"
            class="rounded-full px-3 text-white"
            :class="leftVisible ? '[--ui-primary:var(--ui-color-primary-500)] ring-2 ring-white/40' : '[--ui-primary:var(--ui-color-primary-600)]'"
            :aria-label="leftVisible ? '좌측 패널 닫기' : '좌측 패널 열기'"
            :aria-expanded="leftVisible"
            @click="handleToggleLeft"
          >
            <Icon
              :name="leftVisible ? 'i-lucide-chevron-left' : 'i-lucide-chevron-right'"
              mode="svg"
              class="size-4 [&_path]:stroke-3 text-white"
            />
            <span class="text-xs font-semibold">좌측</span>
          </UButton>
        </div>

        <!-- 중앙 햄버거 메뉴 버튼 -->
        <div class="flex shrink-0 items-center justify-center">
          <UButton
            color="neutral"
            :variant="mobileMenuOpen ? 'solid' : 'subtle'"
            size="sm"
            class="rounded-full px-4"
            :icon="mobileMenuOpen ? 'i-lucide-x' : 'i-lucide-menu'"
            :aria-label="mobileMenuOpen ? '메뉴 닫기' : '메뉴 열기'"
            :aria-expanded="mobileMenuOpen"
            @click="handleToggleMenu"
          >
            <span class="text-xs font-semibold">메뉴</span>
          </UButton>
        </div>

        <!-- 우측 패널 컨트롤 버튼 -->
        <div class="flex flex-1 items-center justify-end">
          <UButton
            v-if="showControllers && page.enabled('right')"
            color="neutral"
            :variant="rightVisible ? 'solid' : 'subtle'"
            size="sm"
            class="rounded-full px-3"
            :aria-label="rightVisible ? '우측 패널 닫기' : '우측 패널 열기'"
            :aria-expanded="rightVisible"
            @click="handleToggleRight"
          >
            <span class="text-xs font-semibold">우측</span>
            <Icon
              :name="rightVisible ? 'i-lucide-chevron-right' : 'i-lucide-chevron-left'"
              mode="svg"
              class="size-4 [&_path]:stroke-3"
            />
          </UButton>
        </div>
      </div>
    </footer>
  </div>
</template>
