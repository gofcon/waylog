<script setup lang="ts">
// 로그인 페이지 (nuxtbase 기본 /login 덮어쓰기: Google + 이메일 로그인/회원가입 지원)
// 보호 페이지(definePageMeta({ auth: true }))에 비로그인 접근 시 ?redirect= 와 함께 이 페이지로 이동
definePageMeta({ layout: false, header: false, footer: false })

const appConfig = useAppConfig()
const route = useRoute()
const { t } = useI18n()

useSeoMeta({ title: () => t('nuxtbase.user.login') })

const redirectPath = computed(() => safeRedirect(route.query.redirect, appConfig.auth.home))

// Google 로그인 완료 후 돌아올 절대 URL
const callbackUrl = computed(() =>
  import.meta.client ? new URL(redirectPath.value, window.location.origin).href : undefined
)

// Google 로그인 실패로 돌아오면 ?error=... 가 붙음
const oauthError = computed(() => (typeof route.query.error === 'string' ? route.query.error : ''))

const handleSuccess = () => navigateTo(redirectPath.value, { replace: true })
</script>

<template>
  <div class="flex flex-1 items-center justify-center bg-muted p-4">
    <UCard class="w-full max-w-sm" :ui="{ body: 'space-y-6' }">
      <header class="flex flex-col items-center gap-3 text-center">
        <NuxtImg
          :src="appConfig.site.logo"
          :alt="appConfig.site.name"
          width="48"
          height="48"
          class="size-12 rounded-md"
        />
        <h1 class="text-xl font-bold text-highlighted">
          {{ $t('nuxtbase.login.title', { name: appConfig.site.name }) }}
        </h1>
        <p class="text-sm text-muted">
          {{ $t('user.loginModalDesc') }}
        </p>
      </header>

      <UAlert
        v-if="oauthError"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="$t('nuxtbase.login.failed', { error: oauthError })"
      />

      <AppLoginForm :callback-url="callbackUrl" @success="handleSuccess" />
    </UCard>
  </div>
</template>
