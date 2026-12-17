<template>
  <div class="relative inline-block text-left">
    <!-- 1. 로그인 상태일 때: 프로필 버튼 -->
    <div v-if="user" class="flex items-center">
      <!-- 프로필 아바타 및 계정 메뉴 버튼 -->
      <UButton
        type="button"
        color="neutral"
        variant="ghost"
        size="xs"
        class="h-[30px] px-1.5 py-0 rounded-lg bg-white/10 hover:bg-white/20 active:bg-white/20 transition-colors border border-white/20 text-white hover:text-white cursor-pointer"
        :avatar="{
          src: user.image || undefined,
          alt: user.name || user.email || 'U',
          loading: 'lazy'
        }"
        :aria-label="user.name || user.email || $t('user.profileAlt')"
        @click="toggleProfileDropdown"
      />

      <!-- 닫기용 투명 백드롭 -->
      <div v-if="isDropdownOpen" class="fixed inset-0 z-40" @click="isDropdownOpen = false" />

      <!-- 사용자 드롭다운 팝오버 -->
      <div v-if="isDropdownOpen" class="gof-popup absolute top-full right-0 mt-2 w-64 rounded-2xl bg-default border border-default shadow-xl p-3 z-50 space-y-3 text-highlighted">
        <div class="flex items-center gap-3 pb-2.5 border-b border-muted">
          <UAvatar
            :src="user.image || undefined"
            :alt="user.name || user.email || 'U'"
            size="md"
            class="size-10 rounded-xl bg-gradient-to-br from-gof-500 to-gof-700"
            :ui="{ fallback: 'text-white font-bold text-sm' }"
          />
          <div class="flex-1 min-w-0">
            <p class="text-xs font-bold text-highlighted truncate">
              {{ user.name }}
            </p>
            <p class="text-[11px] text-muted truncate">
              {{ user.email }}
            </p>
            <p v-if="activeOrg" class="text-[10px] text-primary-700 dark:text-primary-400 font-semibold truncate mt-0.5">
              {{ $t('user.orgPrefix') }}: {{ activeOrg.name }} ({{ activeOrg.role }})
            </p>
          </div>
        </div>

        <div class="space-y-1 text-xs">
          <NuxtLink to="/settings?tab=family" class="flex items-center justify-between px-2.5 py-2 rounded-lg text-toned hover:bg-elevated transition-colors" @click="isDropdownOpen = false">
            <GIconText
              icon="i-lucide-building"
              icon-class="text-primary-500"
              :label="$t('user.orgManage')"
              class="gap-2"
            />
            <span v-if="receivedInvites.length > 0" class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-warning-100 dark:bg-warning-950 text-warning-700 dark:text-warning-300">
              {{ receivedInvites.length }}
            </span>
          </NuxtLink>

          <NuxtLink
            to="/settings?tab=devices"
            class="flex items-center px-2.5 py-2 rounded-lg text-toned hover:bg-elevated transition-colors"
            @click="isDropdownOpen = false"
          >
            <GIconText
              icon="i-lucide-smartphone"
              icon-class="text-primary-500"
              :label="$t('user.deviceManage')"
              class="gap-2"
            />
          </NuxtLink>
        </div>

        <!-- 언어 선택 (nuxtbase i18n 연동, 쿠키 i18n_locale 자동 저장) -->
        <div class="pt-2 border-t border-muted">
          <div class="flex items-center justify-between gap-2 px-2.5 py-1">
            <GIconText
              icon="i-lucide-languages"
              icon-class="size-3.5 text-primary-500"
              :label="$t('nuxtbase.user.language')"
              class="text-xs text-muted"
            />
            <div class="inline-flex items-center gap-1">
              <UButton
                v-for="item in localeOptions"
                :key="item.code"
                type="button"
                size="xs"
                :color="locale === item.code ? 'primary' : 'neutral'"
                :variant="locale === item.code ? 'solid' : 'ghost'"
                :class="[
                  'px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer',
                  locale === item.code
                    ? 'text-white'
                    : 'text-toned hover:bg-elevated'
                ]"
                @click="setLocale(item.code)"
              >
                {{ item.name }}
              </UButton>
            </div>
          </div>
        </div>

        <div class="pt-2 border-t border-muted">
          <UButton
            type="button"
            color="error"
            variant="ghost"
            size="xs"
            icon="i-lucide-log-out"
            block
            :loading="isSigningOut"
            @click="handleSignOut"
          >
            {{ isSigningOut ? $t('user.signingOut') : $t('nuxtbase.user.logout') }}
          </UButton>
        </div>
      </div>
    </div>

    <!-- 2. 미로그인 상태일 때 로그인 버튼 및 팝업창 -->
    <div v-else class="relative inline-block">
      <UButton
        type="button"
        color="neutral"
        variant="ghost"
        size="xs"
        class="h-[30px] px-2.5 py-0 rounded-lg bg-white/15 hover:bg-white/25 active:bg-white/25 border border-white/25 text-white hover:text-white text-xs font-semibold transition-colors cursor-pointer"
        :aria-label="$t('nuxtbase.user.login')"
        @click="isLoginModalOpen = !isLoginModalOpen"
      >
        <GIconText
          icon="i-lucide-log-in"
          icon-class="size-3.5"
          label-class="sr-only lg:not-sr-only"
          :label="$t('nuxtbase.user.login')"
        />
      </UButton>

      <!-- 닫기용 투명 백드롭 -->
      <div
        v-if="isLoginModalOpen"
        class="fixed inset-0 z-40"
        @click="isLoginModalOpen = false"
      />

      <!-- 3. 로그인 팝업창 -->
      <div
        v-if="isLoginModalOpen"
        class="gof-popup absolute top-full right-0 mt-2 w-[340px] lg:w-[400px] max-w-[calc(100vw-2rem)] bg-default border border-default rounded-3xl p-5 shadow-2xl z-50 space-y-4 text-highlighted"
      >
        <!-- 모달 헤더 -->
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-gof-500 to-gof-700 text-white flex items-center justify-center">
              <UIcon name="i-lucide-users" class="text-lg" />
            </div>
            <div>
              <h3 class="font-bold text-base text-highlighted">
                {{ $t('user.loginModalTitle') }}
              </h3>
              <p class="text-xs text-muted">
                {{ $t('user.loginModalDesc') }}
              </p>
            </div>
          </div>
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            size="sm"
            square
            icon="i-lucide-x"
            class="text-muted hover:text-toned rounded-lg cursor-pointer"
            :aria-label="$t('user.close')"
            @click="isLoginModalOpen = false"
          />
        </div>

        <AppLoginForm :callback-url="loginCallbackUrl" @success="isLoginModalOpen = false" />

        <!-- 언어 선택 -->
        <div class="pt-3 border-t border-muted flex items-center justify-between gap-2">
          <GIconText
            icon="i-lucide-languages"
            icon-class="size-3.5 text-primary-500"
            :label="$t('nuxtbase.user.language')"
            class="text-xs text-muted"
          />
          <div class="inline-flex items-center gap-1">
            <UButton
              v-for="item in localeOptions"
              :key="item.code"
              type="button"
              size="xs"
              :color="locale === item.code ? 'primary' : 'neutral'"
              :variant="locale === item.code ? 'solid' : 'ghost'"
              :class="[
                'px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer',
                locale === item.code
                  ? 'text-white'
                  : 'text-toned hover:bg-elevated'
              ]"
              @click="setLocale(item.code)"
            >
              {{ item.name }}
            </UButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { OrganizationDetails } from '#shared/types/domain'
import { authClient } from '~/utils/auth-client'

const session = authClient.useSession()
const user = computed(() => session.value?.data?.user || null)
const { t, locale, locales, setLocale } = useI18n()

const LOCALE_FLAGS: Record<string, string> = {
  ko: '🇰🇷',
  en: '🇺🇸'
}

const localeOptions = computed(() =>
  locales.value.map((item) => {
    const flag = LOCALE_FLAGS[item.code]
    const name = item.name ?? item.code
    return {
      code: item.code,
      name: flag ? `${flag} ${name}` : name
    }
  })
)

// 조직 상세 정보 및 초대장 상태는 프로필 드롭다운을 열 때만 지연 조회 (설정 페이지와 캐시 키 공유)
const { data: orgData, execute: fetchOrgData } = useLazyFetch<OrganizationDetails>('/api/organization/details', {
  key: 'waylog-org-details',
  immediate: false
})
const activeOrg = computed(() => orgData.value?.activeOrg || null)
const receivedInvites = computed(() => orgData.value?.receivedInvitations || [])

const isDropdownOpen = ref(false)
const isLoginModalOpen = ref(false)

watch(isDropdownOpen, (open) => {
  if (open && !orgData.value) {
    fetchOrgData()
  }
})

const toggleProfileDropdown = () => {
  isDropdownOpen.value = !isDropdownOpen.value
}

const notify = useNotify()

const isSigningOut = ref(false)
const auth = useAuth()
const appConfig = useAppConfig()
const route = useRoute()

// Google 로그인 후 현재 페이지로 복귀
const loginCallbackUrl = computed(() =>
  import.meta.client ? new URL(route.fullPath, window.location.origin).href : undefined
)

// 로그아웃
const handleSignOut = async () => {
  isSigningOut.value = true
  try {
    await authClient.signOut()
    isDropdownOpen.value = false
    // nuxtbase 세션 상태도 비워 auth 미들웨어가 보호 페이지에서 로그인 화면으로 보내도록 함
    auth.session.value = null
    await navigateTo(appConfig.auth.loginPath)
  } catch (err: unknown) {
    notify.fromError(err, t('user.error.signOutFailedTitle'))
  } finally {
    isSigningOut.value = false
  }
}

// 외부 클릭 감지 시 드롭다운 닫기
const handleOutsideClick = (e: MouseEvent) => {
  const target = e.target as HTMLElement
  if (!target.closest('.relative.inline-block')) {
    isDropdownOpen.value = false
    isLoginModalOpen.value = false
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('click', handleOutsideClick)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('click', handleOutsideClick)
  }
})
</script>
