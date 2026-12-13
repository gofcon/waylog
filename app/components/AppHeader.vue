<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const props = withDefaults(defineProps<{
  /** 없으면 app/data/menus/header.json 메뉴 사용 */
  items?: NavigationMenuItem[]
  /** left/right 패널 컨트롤러 표시. false 면 항상 숨김 (예: error 페이지) */
  controllers?: boolean
}>(), {
  items: undefined,
  controllers: true
})

const appConfig = useAppConfig()
// 메뉴 데이터: app/data/menus/header.json (useMenu)
const headerMenu = useMenu('header')
const items = computed(() => props.items ?? headerMenu.value)

// 모바일 풋터 햄버거 버튼과 공유하는 네비게이션 드로어 열림 상태
const mobileMenuOpen = useState('app-mobile-menu-open', () => false)

// 컨트롤러: 현재 페이지의 layout 이 패널 없는 layout(app.config header.noControllerLayouts)이면 숨김
const route = useRoute()
const showControllers = computed(() => {
  if (!props.controllers) return false
  const layout = route.meta.layout
  if (layout === false) return false
  return !appConfig.header.noControllerLayouts.includes(String(layout ?? 'default'))
})

// 페이지가 패널을 끈 경우(definePageMeta({ panels: { left: false } }))도 컨트롤러 숨김
const page = usePagePanels()

const { isDesktop, leftBoundary, leftVisible, rightVisible, toggleLeft, toggleRight } = useAppPanels()

// 데스크톱으로 전환되면 모바일 메뉴 드로어 자동 닫기
watch(isDesktop, (desktop) => {
  if (desktop) mobileMenuOpen.value = false
})

// desktop 에서는 컨트롤러를 left 패널 경계선 위(header 세로 가운데)에 고정
const alignToBoundary = computed(() =>
  isDesktop.value && appConfig.header.fullWidth
)

const GAP = 16
const logoRef = useTemplateRef<{ $el: HTMLElement }>('logo')
const navRef = useTemplateRef<{ $el: Node }>('nav')
const controllerRef = useTemplateRef<{ $el: HTMLElement }>('controller')
const minLeft = ref(0)
const maxLeft = ref<number | null>(null)

function navElement() {
  let node: Node | null | undefined = navRef.value?.$el
  while (node && !(node instanceof Element)) node = node.nextSibling
  return node ?? undefined
}

function updateRange() {
  const logo = logoRef.value?.$el
  const header = logo?.closest('header')
  if (!logo || !header) return
  const headerLeft = header.getBoundingClientRect().left
  const half = (controllerRef.value?.$el.getBoundingClientRect().width ?? 28) / 2
  minLeft.value = logo.getBoundingClientRect().right - headerLeft + GAP + half
  const nav = navElement()
  const firstContent = nav?.querySelector('a, button')?.firstElementChild ?? nav
  maxLeft.value = firstContent ? firstContent.getBoundingClientRect().left - headerLeft - GAP - half : null
}

let rangeObserver: ResizeObserver | undefined
onMounted(() => {
  updateRange()
  rangeObserver = new ResizeObserver(updateRange)
  const logo = logoRef.value?.$el
  const nav = navElement()
  if (logo) rangeObserver.observe(logo)
  if (nav) rangeObserver.observe(nav)
  const header = logo?.closest('header')
  if (header) rangeObserver.observe(header)
})
onBeforeUnmount(() => rangeObserver?.disconnect())

const controllerLeft = computed(() => maxLeft.value == null
  ? `max(${minLeft.value}px, ${leftBoundary.value})`
  : `clamp(${minLeft.value}px, ${leftBoundary.value}, ${maxLeft.value}px)`
)
</script>

<template>
  <!-- gof-header: light/dark 공통 gof 배경 + 내부 토큰 재정의 (main.css) -->
  <!-- 모바일(< lg)에서는 햄버거 버튼과 패널 컨트롤러를 AppFooter로 이동 (:toggle="false") -->
  <UHeader
    v-model:open="mobileMenuOpen"
    mode="drawer"
    :toggle="false"
    class="gof-header"
    :ui="{
      root: 'bg-default border-transparent backdrop-blur-none',
      container: appConfig.header.fullWidth ? 'max-w-none' : undefined
    }"
  >
    <template #left>
      <NuxtLink
        ref="logo"
        to="/"
        class="flex items-center gap-2 rounded-md outline-primary/50 focus-visible:outline-2"
      >
        <NuxtImg
          :src="appConfig.site.logo"
          :alt="appConfig.site.name"
          width="32"
          height="32"
          class="size-7 sm:size-8 rounded-sm"
        />
        <span class="hidden sm:inline text-lg font-bold text-highlighted">{{ appConfig.site.name }}</span>
      </NuxtLink>

      <!-- left 패널 컨트롤러: 데스크톱(lg 이상)에서만 헤더 표시, 모바일에서는 AppFooter로 이동 -->
      <UTooltip
        v-if="showControllers && page.enabled('left')"
        :text="leftVisible ? 'Hide left panel' : 'Show left panel'"
        :kbds="['meta', 'B']"
      >
        <UButton
          ref="controller"
          color="primary"
          variant="solid"
          size="sm"
          square
          class="hidden lg:inline-flex rounded-full [--ui-primary:var(--ui-color-primary-600)]"
          :class="alignToBoundary ? 'absolute top-1/2 z-10 -translate-1/2' : 'ms-2'"
          :style="alignToBoundary ? { left: controllerLeft } : undefined"
          :aria-label="leftVisible ? 'Hide left panel' : 'Show left panel'"
          :aria-expanded="leftVisible"
          @click="toggleLeft"
        >
          <Icon
            :name="leftVisible ? 'i-lucide-chevron-left' : 'i-lucide-chevron-right'"
            mode="svg"
            class="size-4 [&_path]:stroke-3 text-default"
          />
        </UButton>
      </UTooltip>

      <slot name="left" />
    </template>

    <!-- 팝업(viewport)은 gof-popup 으로 light/dark 별 색상 적용 -->
    <UNavigationMenu
      ref="nav"
      :items="items"
      variant="link"
      color="primary"
      content-orientation="vertical"
      highlight
      highlight-color="primary"
      :ui="{
        viewport: 'gof-popup',
        childLink: 'hover:before:bg-elevated focus-visible:before:bg-elevated'
      }"
    />

    <template #right>
      <div
        id="header-actions"
        class="flex items-center gap-1.5 empty:hidden"
      />

      <!-- 앱 공통 항목: 날짜 선택기 -->
      <AppHeaderRight />

      <slot name="right" />

      <UColorModeButton />

      <AppUserMenu />

      <!-- right 패널 컨트롤러: 데스크톱(lg 이상)에서만 헤더 표시, 모바일에서는 AppFooter로 이동 -->
      <UTooltip
        v-if="showControllers && page.enabled('right')"
        :text="rightVisible ? 'Hide right panel' : 'Show right panel'"
        :kbds="['meta', 'alt', 'B']"
      >
        <UButton
          color="neutral"
          variant="subtle"
          size="sm"
          square
          class="hidden lg:inline-flex ms-1 rounded-full"
          :aria-label="rightVisible ? 'Hide right panel' : 'Show right panel'"
          :aria-expanded="rightVisible"
          @click="toggleRight"
        >
          <Icon
            :name="rightVisible ? 'i-lucide-chevron-right' : 'i-lucide-chevron-left'"
            mode="svg"
            class="size-4 [&_path]:stroke-3"
          />
        </UButton>
      </UTooltip>
    </template>

    <!-- 모바일 drawer 는 body 로 teleport → 풋터 햄버거 버튼으로 열림 -->
    <template #body>
      <UNavigationMenu
        :items="items"
        variant="link"
        color="primary"
        orientation="vertical"
        content-orientation="vertical"
        highlight
        highlight-color="primary"
        class="-mx-2.5"
      />
    </template>
  </UHeader>
</template>
