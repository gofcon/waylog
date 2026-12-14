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
        class="h-[30px] gap-1.5 pl-1 pr-2 py-0 rounded-lg bg-white/10 hover:bg-white/20 active:bg-white/20 transition-colors border border-white/20 text-white hover:text-white cursor-pointer"
        @click="toggleProfileDropdown"
      >
        <UAvatar
          :src="user.image || undefined"
          :alt="user.name || user.email || 'U'"
          size="2xs"
          class="rounded-md ring-1 ring-white/30 bg-gradient-to-br from-primary-500 to-primary-700 shadow-sm"
          :ui="{ fallback: 'text-white font-bold text-[11px]' }"
        />
        <span class="text-xs font-semibold text-white hidden lg:inline max-w-[90px] truncate">
          {{ user.name || user.email?.split('@')[0] }}
        </span>
        <UIcon name="i-lucide-chevron-down" class="text-xs text-white/70" />
      </UButton>

      <!-- 닫기용 투명 백드롭 -->
      <div
        v-if="isDropdownOpen"
        class="fixed inset-0 z-40"
        @click="isDropdownOpen = false"
      />

      <!-- 사용자 드롭다운 팝오버 -->
      <div
        v-if="isDropdownOpen"
        class="gof-popup absolute top-full right-0 mt-2 w-64 rounded-2xl bg-default border border-default shadow-xl p-3 z-50 space-y-3 text-highlighted"
      >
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
          <NuxtLink
            to="/settings?tab=family"
            class="flex items-center justify-between px-2.5 py-2 rounded-lg text-toned hover:bg-elevated transition-colors"
            @click="isDropdownOpen = false"
          >
            <GIconText
              icon="i-lucide-building"
              icon-class="text-primary-500"
              :label="$t('user.orgManage')"
              class="gap-2"
            />
            <span
              v-if="receivedInvites.length > 0"
              class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-warning-100 dark:bg-warning-950 text-warning-700 dark:text-warning-300"
            >
              {{ receivedInvites.length }}
            </span>
          </NuxtLink>

          <NuxtLink
            to="/settings?tab=family"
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

        <!-- 탭 버튼 -->
        <div class="flex p-1 bg-elevated rounded-xl text-xs font-semibold">
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            size="xs"
            :class="[
              'flex-1 justify-center py-1.5 rounded-lg text-xs font-semibold cursor-pointer',
              activeTab === 'google'
                ? 'bg-default hover:bg-default text-highlighted shadow-sm'
                : 'text-muted hover:text-default hover:bg-transparent'
            ]"
            @click="activeTab = 'google'"
          >
            <GIconText icon="i-lucide-mail" :label="$t('user.tabGoogle')" />
          </UButton>
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            size="xs"
            :class="[
              'flex-1 justify-center py-1.5 rounded-lg text-xs font-semibold cursor-pointer',
              activeTab === 'email'
                ? 'bg-default hover:bg-default text-highlighted shadow-sm'
                : 'text-muted hover:text-default hover:bg-transparent'
            ]"
            @click="activeTab = 'email'"
          >
            <GIconText icon="i-lucide-key-round" :label="$t('user.tabEmail')" />
          </UButton>
        </div>

        <!-- 탭 1: Google 로그인 -->
        <div v-if="activeTab === 'google'" class="space-y-4 pt-1">
          <!-- A: Google OAuth가 설정되어 있는 경우 (정식 Google OAuth) -->
          <div v-if="authStatus && authStatus.isGoogleConfigured" class="space-y-4">
            <div class="p-4 rounded-2xl bg-gof-50/50 dark:bg-gof-900/20 border border-gof-100 dark:border-gof-700/40 text-xs text-gof-700 dark:text-gof-300">
              <GIconText
                as="p"
                icon="i-lucide-info"
                :truncate="false"
                class="font-medium mb-1"
              >
                {{ $t('user.googleOneClickTitle') }}
              </GIconText>
              <p class="text-[11px] text-muted">
                {{ $t('user.googleOneClickDesc') }}
              </p>
            </div>

            <UButton
              type="button"
              color="neutral"
              variant="outline"
              block
              :disabled="isGoogleLoading"
              class="py-3 px-4 rounded-xl bg-default hover:bg-muted text-default font-semibold text-xs justify-center gap-2.5 shadow-sm transition-colors cursor-pointer"
              @click="handleGoogleSignIn"
            >
              <!-- Google 컬러 G 로고 SVG -->
              <svg class="w-4 h-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>{{ isGoogleLoading ? $t('user.googleConnecting') : $t('user.googleContinue') }}</span>
            </UButton>
          </div>

          <!-- B: Google OAuth가 아직 미설정된 경우 -->
          <div v-else class="space-y-3.5">
            <div class="p-3.5 rounded-2xl bg-warning-50/70 dark:bg-warning-950/30 border border-warning-200/80 dark:border-warning-900/50 text-xs text-warning-800 dark:text-warning-200">
              <GIconText
                as="p"
                icon="i-lucide-shield-alert"
                icon-class="text-warning-500 text-sm"
                :truncate="false"
                class="font-bold mb-1"
              >
                {{ $t('user.googleNotConfiguredTitle') }}
              </GIconText>
              <p class="text-[11px] text-toned leading-relaxed">
                {{ $t('user.googleNotConfiguredDesc') }}
              </p>
            </div>

            <UButton
              size="sm"
              color="primary"
              variant="soft"
              icon="i-lucide-mail"
              class="w-full justify-center"
              @click="activeTab = 'email'"
            >
              {{ $t('user.switchToEmailAuth') }}
            </UButton>

            <!-- 공식 Google Cloud OAuth 가이드 (아코디언) -->
            <div class="pt-2 border-t border-muted text-xs">
              <UButton
                type="button"
                color="neutral"
                variant="ghost"
                size="xs"
                block
                class="justify-between px-0 py-1 text-muted hover:text-toned hover:bg-transparent transition-colors cursor-pointer"
                @click="showOAuthGuide = !showOAuthGuide"
              >
                <GIconText
                  icon="i-lucide-help-circle"
                  :label="$t('user.oauthGuideToggle')"
                  class="text-[11px] gap-1"
                />
                <UIcon :name="showOAuthGuide ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="text-xs" />
              </UButton>

              <div v-if="showOAuthGuide" class="mt-2 p-3 rounded-xl bg-muted border border-default text-[11px] space-y-2 text-toned">
                <p class="font-medium text-default">
                  {{ $t('user.oauthGuideIntro') }}
                </p>
                <ol class="list-decimal list-inside space-y-1 text-muted pl-1">
                  <li>{{ $t('user.oauthGuideStep1') }}</li>
                  <li>{{ $t('user.oauthGuideStep2') }}</li>
                  <li>
                    {{ $t('user.oauthGuideStep3') }}
                    <div class="mt-1 p-1.5 bg-default rounded font-mono text-[10px] text-primary-700 dark:text-primary-400 select-all break-all">
                      {{ authStatus?.redirectUri || 'http://localhost:3000/api/auth/callback/google' }}
                    </div>
                  </li>
                  <li>{{ $t('user.oauthGuideStep4') }}</li>
                </ol>
              </div>
            </div>
          </div>
        </div>

        <!-- 탭 2: 이메일 로그인 / 회원가입 -->
        <div v-else class="space-y-3 pt-1 text-xs">
          <p class="text-[11px] text-muted">
            {{ $t('user.emailAuthDesc') }}
          </p>

          <div class="pt-1 space-y-2">
            <div>
              <label class="block font-medium text-toned mb-1 text-[11px]">{{ $t('user.nameLabel') }}</label>
              <UInput
                v-model="customName"
                type="text"
                size="sm"
                :placeholder="$t('user.namePlaceholder')"
                class="w-full"
              />
            </div>
            <div>
              <label class="block font-medium text-toned mb-1 text-[11px]">{{ $t('user.emailLabel') }}</label>
              <UInput
                v-model="customEmail"
                type="email"
                size="sm"
                :placeholder="$t('user.emailPlaceholder')"
                class="w-full"
              />
            </div>
            <div>
              <label class="block font-medium text-toned mb-1 text-[11px]">{{ $t('user.passwordLabel') }}</label>
              <UInput
                v-model="customPassword"
                type="password"
                size="sm"
                :placeholder="$t('user.passwordPlaceholder')"
                class="w-full"
                @keyup.enter="handleEmailSignIn"
              />
            </div>

            <div class="flex gap-2 pt-1">
              <UButton
                size="sm"
                color="primary"
                variant="solid"
                class="flex-1 justify-center"
                :loading="isEmailLoading"
                @click="handleEmailSignIn"
              >
                {{ $t('user.signIn') }}
              </UButton>
              <UButton
                size="sm"
                color="neutral"
                variant="outline"
                class="flex-1 justify-center"
                :loading="isEmailLoading"
                @click="handleEmailSignUp"
              >
                {{ $t('user.signUp') }}
              </UButton>
            </div>
          </div>
        </div>

        <!-- 에러 메시지 알림 -->
        <div v-if="authError" class="p-2.5 rounded-xl bg-error-50 dark:bg-error-950/40 text-error-700 dark:text-error-300 border border-error-200 dark:border-error-800 text-xs">
          {{ authError }}
        </div>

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

// Google OAuth 설정 여부 및 리디렉션 URI는 로그인 모달을 열 때만 지연 조회
const { data: authStatus, execute: fetchAuthStatus } = useLazyFetch<{ isGoogleConfigured: boolean, redirectUri: string }>('/api/auth/status', {
  key: 'waylog-auth-status',
  immediate: false
})

const isDropdownOpen = ref(false)
const isLoginModalOpen = ref(false)
const activeTab = ref<'google' | 'email'>('google')

watch(isDropdownOpen, (open) => {
  if (open && !orgData.value) {
    fetchOrgData()
  }
})

watch(isLoginModalOpen, (open) => {
  if (open && !authStatus.value) {
    fetchAuthStatus()
  }
})

const toggleProfileDropdown = () => {
  isDropdownOpen.value = !isDropdownOpen.value
}

const notify = useNotify()

const isGoogleLoading = ref(false)
const isEmailLoading = ref(false)
const isSigningOut = ref(false)
const authError = ref('')
const showOAuthGuide = ref(false)

const customName = ref('')
const customEmail = ref('')
const customPassword = ref('')

// Google 소셜 로그인 실행
const handleGoogleSignIn = async () => {
  if (authStatus.value && !authStatus.value.isGoogleConfigured) {
    authError.value = t('user.error.googleNotConfigured')
    return
  }
  isGoogleLoading.value = true
  authError.value = ''
  try {
    const res = await authClient.signIn.social({
      provider: 'google',
      callbackURL: typeof window !== 'undefined' ? window.location.href : '/'
    })
    if (res?.error) {
      if (res.error.message?.includes('provider') || res.error.status === 404) {
        authError.value = t('user.error.googleServerNotConfigured')
      } else {
        authError.value = res.error.message || t('user.error.googleFailed')
      }
    }
  } catch (err: unknown) {
    authError.value = toErrorMessage(err, t('user.error.googleGeneric')) ?? t('user.error.googleGeneric')
  } finally {
    isGoogleLoading.value = false
  }
}

// 로그아웃
const handleSignOut = async () => {
  isSigningOut.value = true
  try {
    await authClient.signOut()
    isDropdownOpen.value = false
  } catch (err: unknown) {
    notify.fromError(err, t('user.error.signOutFailedTitle'))
  } finally {
    isSigningOut.value = false
  }
}

// 이메일 로그인
const handleEmailSignIn = async () => {
  if (!customEmail.value.trim() || !customPassword.value) {
    authError.value = t('user.error.emailPasswordRequired')
    return
  }
  isEmailLoading.value = true
  authError.value = ''
  try {
    const res = await authClient.signIn.email({
      email: customEmail.value.trim(),
      password: customPassword.value
    })
    if (res?.error) {
      authError.value = res.error.message || t('user.error.invalidCredentials')
    } else {
      customPassword.value = ''
      isLoginModalOpen.value = false
    }
  } catch (err: unknown) {
    authError.value = toErrorMessage(err, t('user.error.signInFailed')) ?? t('user.error.signInFailed')
  } finally {
    isEmailLoading.value = false
  }
}

// 이메일 회원가입
const handleEmailSignUp = async () => {
  if (!customEmail.value.trim() || !customPassword.value) {
    authError.value = t('user.error.emailPasswordRequired')
    return
  }
  if (customPassword.value.length < 8) {
    authError.value = t('user.error.passwordMinLength')
    return
  }
  isEmailLoading.value = true
  authError.value = ''
  try {
    const res = await authClient.signUp.email({
      name: customName.value.trim() || customEmail.value.trim().split('@')[0],
      email: customEmail.value.trim(),
      password: customPassword.value
    })
    if (res?.error) {
      authError.value = res.error.message || t('user.error.signUpFailed')
    } else {
      customPassword.value = ''
      isLoginModalOpen.value = false
    }
  } catch (err: unknown) {
    authError.value = toErrorMessage(err, t('user.error.signUpFailed')) ?? t('user.error.signUpFailed')
  } finally {
    isEmailLoading.value = false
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
