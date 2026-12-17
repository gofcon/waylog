<template>
  <div class="space-y-4">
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
    <UAlert
      v-if="authError"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="authError"
    />
  </div>
</template>

<script setup lang="ts">
import { authClient } from '~/utils/auth-client'

/**
 * 로그인 폼 (Google OAuth · 이메일 로그인/회원가입)
 * - AppUserMenu 헤더 팝업과 /login 페이지에서 공유
 * - 이메일 로그인 성공 시 nuxtbase useAuth() 세션을 갱신해 auth 라우트 미들웨어가 즉시 반영되도록 함
 */
const props = defineProps<{
  /** Google 로그인 완료 후 돌아올 URL (기본: 현재 페이지) */
  callbackUrl?: string
}>()

const emit = defineEmits<{
  success: []
}>()

const { t } = useI18n()
const { fetchSession } = useAuth()

// Google OAuth 설정 여부 및 리디렉션 URI (폼이 열릴 때 조회)
const { data: authStatus } = useLazyFetch<{ isGoogleConfigured: boolean, redirectUri: string }>('/api/auth/status', {
  key: 'waylog-auth-status'
})

const activeTab = ref<'google' | 'email'>('google')
const isGoogleLoading = ref(false)
const isEmailLoading = ref(false)
const authError = ref('')
const showOAuthGuide = ref(false)

const customName = ref('')
const customEmail = ref('')
const customPassword = ref('')

const completeSignIn = async () => {
  customPassword.value = ''
  await fetchSession()
  emit('success')
}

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
      callbackURL: props.callbackUrl || (typeof window !== 'undefined' ? window.location.href : '/')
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
      await completeSignIn()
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
      await completeSignIn()
    }
  } catch (err: unknown) {
    authError.value = toErrorMessage(err, t('user.error.signUpFailed')) ?? t('user.error.signUpFailed')
  } finally {
    isEmailLoading.value = false
  }
}
</script>
