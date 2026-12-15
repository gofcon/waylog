<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.whatsappAdmin.title')"
      :tooltip="$t('settings.whatsappAdmin.description')"
      icon="i-lucide-message-circle"
      icon-class="text-primary-600 dark:text-primary-400"
    >
      <template #actions>
        <UBadge
          v-if="linkedUserCount > 0"
          color="primary"
          variant="subtle"
          size="sm"
        >
          {{ $t('settings.whatsappAdmin.linkedUsersBadge', { count: linkedUserCount }) }}
        </UBadge>
        <UButton
          color="primary"
          size="sm"
          icon="i-lucide-check"
          :loading="isSaving"
          @click="emit('save')"
        >
          {{ $t('settings.whatsappAdmin.save') }}
        </UButton>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <!-- 0. Telegram Bot API 설정 (무료 · 심사 없음 · 원클릭 웹훅 등록) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.whatsappAdmin.telegram.title')"
      :tooltip="$t('settings.whatsappAdmin.telegram.description')"
      icon="i-lucide-send"
      icon-class="text-info-600 dark:text-info-400"
      :ui="{ body: 'space-y-4 text-xs' }"
    >
      <template #actions>
        <div class="flex items-center gap-1.5 flex-wrap">
          <UBadge
            v-if="linkedTelegramUserCount > 0"
            color="info"
            variant="soft"
            size="sm"
          >
            {{ $t('settings.whatsappAdmin.linkedUsersBadge', { count: linkedTelegramUserCount }) }}
          </UBadge>
          <UBadge
            :color="isTelegramConfigured ? 'primary' : 'neutral'"
            variant="subtle"
            size="sm"
          >
            {{ isTelegramConfigured ? $t('settings.integrations.whatsapp.configuredBadge') : $t('settings.whatsappAdmin.notConfiguredBadge') }}
          </UBadge>
        </div>
      </template>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <UFormField :label="$t('settings.whatsappAdmin.telegram.botTokenLabel')" size="xs">
          <template v-if="envStatus?.telegram_bot_token || secretStatus?.telegram_bot_token" #hint>
            <UBadge color="primary" variant="subtle" size="xs">
              {{ envStatus?.telegram_bot_token ? $t('settings.integrations.whatsapp.envPriorityBadge') : $t('settings.integrations.whatsapp.dbSavedBadge') }}
            </UBadge>
          </template>
          <UInput
            v-model="settings.telegram_bot_token"
            type="password"
            autocomplete="off"
            :placeholder="secretStatus?.telegram_bot_token ? $t('settings.whatsappAdmin.telegram.botTokenPlaceholderSaved') : $t('settings.whatsappAdmin.telegram.botTokenPlaceholderEmpty')"
            size="sm"
            class="w-full font-mono"
            :ui="{ base: 'text-[11px]' }"
          />
        </UFormField>

        <UFormField :label="$t('settings.whatsappAdmin.telegram.botUsernameLabel')" size="xs">
          <template v-if="envStatus?.telegram_bot_username" #hint>
            <UBadge color="primary" variant="subtle" size="xs">
              {{ $t('settings.integrations.whatsapp.envPriorityBadge') }}
            </UBadge>
          </template>
          <UInput
            v-model="settings.telegram_bot_username"
            :placeholder="$t('settings.whatsappAdmin.telegram.botUsernamePlaceholder')"
            size="sm"
            class="w-full font-mono"
            :ui="{ base: 'text-[11px]' }"
          />
        </UFormField>

        <UFormField :label="$t('settings.whatsappAdmin.telegram.webhookUrlLabel')" size="xs">
          <div class="flex items-center gap-1.5">
            <UInput
              :model-value="telegramWebhookUrl"
              readonly
              size="sm"
              class="flex-1 font-mono"
              :ui="{ base: 'text-[11px] text-toned select-all' }"
            />
            <UButton
              size="xs"
              color="neutral"
              variant="subtle"
              icon="i-lucide-copy"
              @click="copyTelegramWebhookUrl"
            >
              {{ $t('settings.integrations.copy') }}
            </UButton>
          </div>
        </UFormField>

        <UFormField :label="$t('settings.whatsappAdmin.telegram.webhookSecretLabel')" size="xs">
          <template v-if="envStatus?.telegram_webhook_secret" #hint>
            <UBadge color="primary" variant="subtle" size="xs">
              {{ $t('settings.integrations.whatsapp.envPriorityBadge') }}
            </UBadge>
          </template>
          <div class="flex items-center gap-1.5">
            <UInput
              v-model="settings.telegram_webhook_secret"
              :placeholder="$t('settings.whatsappAdmin.telegram.webhookSecretPlaceholder')"
              size="sm"
              class="flex-1 font-mono"
              :ui="{ base: 'text-[11px]' }"
            />
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-dices"
              @click="generateTelegramWebhookSecret"
            >
              {{ $t('settings.integrations.whatsapp.generateTokenButton') }}
            </UButton>
          </div>
        </UFormField>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p class="text-[11px] text-muted">
          {{ $t('settings.whatsappAdmin.telegram.setupHint') }}
        </p>
        <UButton
          size="xs"
          color="primary"
          variant="soft"
          icon="i-lucide-webhook"
          :loading="isRegisteringTelegramWebhook"
          @click="registerTelegramWebhook"
        >
          {{ $t('settings.whatsappAdmin.telegram.registerWebhookButton') }}
        </UButton>
      </div>
    </GBlockSection>

    <!-- 1. Meta WhatsApp Cloud API 자격증명 및 웹훅 설정 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.whatsapp.title')"
      :tooltip="$t('settings.integrations.whatsapp.description')"
      icon="i-lucide-shield-check"
      icon-class="text-primary-600 dark:text-primary-400"
      :ui="{ body: 'space-y-4 text-xs' }"
    >
      <template #actions>
        <UBadge
          v-if="isSystemConfigured"
          color="primary"
          variant="subtle"
          size="sm"
        >
          {{ $t('settings.integrations.whatsapp.configuredBadge') }}
        </UBadge>
        <UBadge
          v-else
          color="neutral"
          variant="subtle"
          size="sm"
        >
          {{ $t('settings.whatsappAdmin.notConfiguredBadge') }}
        </UBadge>
      </template>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <UFormField :label="$t('settings.integrations.whatsapp.callbackUrlLabel')" size="xs">
          <div class="flex items-center gap-1.5">
            <UInput
              :model-value="whatsappWebhookUrl"
              readonly
              size="sm"
              class="flex-1 font-mono"
              :ui="{ base: 'text-[11px] text-toned select-all' }"
            />
            <UButton
              size="xs"
              color="neutral"
              variant="subtle"
              icon="i-lucide-copy"
              @click="copyWhatsappWebhookUrl"
            >
              {{ $t('settings.integrations.copy') }}
            </UButton>
          </div>
        </UFormField>

        <UFormField :label="$t('settings.integrations.whatsapp.verifyTokenLabel')" size="xs">
          <template v-if="envStatus?.whatsapp_verify_token" #hint>
            <UBadge color="primary" variant="subtle" size="xs">
              {{ $t('settings.integrations.whatsapp.envPriorityBadge') }}
            </UBadge>
          </template>
          <div class="flex items-center gap-1.5">
            <UInput
              v-model="settings.whatsapp_verify_token"
              :placeholder="envStatus?.whatsapp_verify_token ? $t('settings.integrations.whatsapp.verifyTokenPlaceholderEnv') : $t('settings.integrations.whatsapp.verifyTokenPlaceholderEmpty')"
              size="sm"
              class="flex-1 font-mono"
              :ui="{ base: 'text-[11px]' }"
            />
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-dices"
              :title="$t('settings.integrations.whatsapp.generateTokenTitle')"
              @click="generateWhatsappVerifyToken"
            >
              {{ $t('settings.integrations.whatsapp.generateTokenButton') }}
            </UButton>
          </div>
        </UFormField>

        <UFormField :label="$t('settings.integrations.whatsapp.appSecretLabel')" size="xs">
          <template v-if="envStatus?.whatsapp_app_secret || secretStatus?.whatsapp_app_secret" #hint>
            <UBadge color="primary" variant="subtle" size="xs">
              {{ envStatus?.whatsapp_app_secret ? $t('settings.integrations.whatsapp.envPriorityBadge') : $t('settings.integrations.whatsapp.dbSavedBadge') }}
            </UBadge>
          </template>
          <UInput
            v-model="settings.whatsapp_app_secret"
            type="password"
            autocomplete="off"
            :placeholder="secretStatus?.whatsapp_app_secret ? $t('settings.integrations.whatsapp.appSecretPlaceholderSaved') : $t('settings.integrations.whatsapp.appSecretPlaceholderEmpty')"
            size="sm"
            class="w-full font-mono"
            :ui="{ base: 'text-[11px]' }"
          />
        </UFormField>

        <UFormField :label="$t('settings.integrations.whatsapp.accessTokenLabel')" size="xs">
          <template v-if="envStatus?.whatsapp_access_token || secretStatus?.whatsapp_access_token" #hint>
            <UBadge color="primary" variant="subtle" size="xs">
              {{ envStatus?.whatsapp_access_token ? $t('settings.integrations.whatsapp.envPriorityBadge') : $t('settings.integrations.whatsapp.dbSavedBadge') }}
            </UBadge>
          </template>
          <UInput
            v-model="settings.whatsapp_access_token"
            type="password"
            autocomplete="off"
            :placeholder="secretStatus?.whatsapp_access_token ? $t('settings.integrations.whatsapp.accessTokenPlaceholderSaved') : $t('settings.integrations.whatsapp.accessTokenPlaceholderEmpty')"
            size="sm"
            class="w-full font-mono"
            :ui="{ base: 'text-[11px]' }"
          />
        </UFormField>

        <UFormField
          :label="$t('settings.whatsappAdmin.businessNumberLabel')"
          :help="$t('settings.whatsappAdmin.businessNumberHelp')"
          size="xs"
          class="lg:col-span-2"
        >
          <template v-if="envStatus?.whatsapp_business_number" #hint>
            <UBadge color="primary" variant="subtle" size="xs">
              {{ $t('settings.integrations.whatsapp.envPriorityBadge') }}
            </UBadge>
          </template>
          <UInput
            v-model="settings.whatsapp_business_number"
            :placeholder="$t('settings.whatsappAdmin.businessNumberPlaceholder')"
            size="sm"
            class="w-full font-mono"
            :ui="{ base: 'text-[11px]' }"
          />
        </UFormField>
      </div>

      <UAlert
        color="neutral"
        variant="soft"
        icon="i-lucide-info"
        :ui="{ root: 'p-2.5', description: 'text-[11px] text-muted' }"
      >
        <template #description>
          <i18n-t keypath="settings.integrations.whatsapp.hint" tag="span">
            <template #saveButton>
              <strong>{{ $t('settings.integrations.whatsapp.hintSaveButton') }}</strong>
            </template>
            <template #metaPath>
              <strong>{{ $t('settings.integrations.whatsapp.hintMetaPath') }}</strong>
            </template>
            <template #messagesField>
              <strong>messages</strong>
            </template>
          </i18n-t>
        </template>
      </UAlert>
    </GBlockSection>

    <!-- 2. 고급 설정: 전역 화이트리스트 및 수동 매핑 폴백 -->
    <UAccordion :items="advancedItems">
      <template #content>
        <div class="pt-2 space-y-3 text-xs">
          <UAlert
            color="info"
            variant="subtle"
            icon="i-lucide-users"
            :description="$t('settings.whatsappAdmin.advancedGuide')"
          />

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <UFormField :label="$t('settings.integrations.whatsapp.allowedNumbersLabel')" size="xs">
              <template v-if="envStatus?.whatsapp_allowed_numbers" #hint>
                <UBadge color="primary" variant="subtle" size="xs">
                  {{ $t('settings.integrations.whatsapp.envPriorityBadge') }}
                </UBadge>
              </template>
              <UInput
                v-model="settings.whatsapp_allowed_numbers"
                :placeholder="$t('settings.integrations.whatsapp.allowedNumbersPlaceholder')"
                size="sm"
                class="w-full font-mono"
                :ui="{ base: 'text-[11px]' }"
              />
            </UFormField>

            <UFormField :label="$t('settings.integrations.whatsapp.userMapLabel')" size="xs">
              <template v-if="envStatus?.whatsapp_user_map" #hint>
                <UBadge color="primary" variant="subtle" size="xs">
                  {{ $t('settings.integrations.whatsapp.envPriorityBadge') }}
                </UBadge>
              </template>
              <UInput
                v-model="settings.whatsapp_user_map"
                :placeholder="$t('settings.integrations.whatsapp.userMapPlaceholder', { example: '821012345678:hong@gmail.com,821098765432:kim@gmail.com' })"
                size="sm"
                class="w-full font-mono"
                :ui="{ base: 'text-[11px]' }"
              />
            </UFormField>
          </div>
        </div>
      </template>
    </UAccordion>
  </UContainer>
</template>

<script setup lang="ts">
import type {
  EnvStatusState,
  SecretStatusState,
  SettingsFormState,
  UserTelegramLinkState,
  UserWhatsAppLinkState
} from '#shared/types/domain'

const settings = defineModel<SettingsFormState>('settings', { required: true })

const props = defineProps<{
  secretStatus?: SecretStatusState
  envStatus?: EnvStatusState
  isSaving?: boolean
}>()

const emit = defineEmits<{
  save: []
}>()

const { t } = useI18n()
const notify = useNotify()

const { data: userWaData } = useLazyFetch<UserWhatsAppLinkState>('/api/user/whatsapp', {
  key: 'waylog-user-whatsapp'
})
const { data: userTgData, refresh: refreshUserTg } = useLazyFetch<UserTelegramLinkState>('/api/user/telegram', {
  key: 'waylog-user-telegram'
})

const linkedUserCount = computed(() => userWaData.value?.linkedUserCount || 0)
const linkedTelegramUserCount = computed(() => userTgData.value?.linkedUserCount || 0)

const isTelegramConfigured = computed(() =>
  Boolean(
    props.envStatus?.telegram_bot_token
    || props.secretStatus?.telegram_bot_token
    || settings.value.telegram_bot_token
  )
)

const telegramWebhookUrl = computed(() => {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/telegram`
  }
  return '/api/sync/telegram'
})

const copyTelegramWebhookUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(telegramWebhookUrl.value)
    notify.success(t('settings.integrations.toast.copiedTitle'), t('settings.whatsappAdmin.telegram.webhookUrlCopied'))
  }
}

const generateTelegramWebhookSecret = () => {
  const bytes = new Uint8Array(18)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  }
  const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  settings.value.telegram_webhook_secret = `waylog_tg_${token}`
  notify.success(t('settings.integrations.toast.tokenGeneratedTitle'), t('settings.integrations.toast.tokenGeneratedDesc'))
}

const isRegisteringTelegramWebhook = ref(false)
const registerTelegramWebhook = async () => {
  isRegisteringTelegramWebhook.value = true
  try {
    const res = await $fetch<{
      success: boolean
      botUsername: string
      webhookSecret: string
      message: string
    }>('/api/settings/telegram-webhook', {
      method: 'POST',
      body: {
        botToken: settings.value.telegram_bot_token || undefined,
        webhookUrl: telegramWebhookUrl.value,
        webhookSecret: settings.value.telegram_webhook_secret || undefined
      }
    })
    settings.value.telegram_bot_username = res.botUsername
    settings.value.telegram_webhook_secret = res.webhookSecret
    if (settings.value.telegram_bot_token.trim()) {
      settings.value.telegram_bot_token = ''
    }
    await refreshUserTg()
    notify.success(t('settings.whatsappAdmin.telegram.registerSuccessTitle'), res.message)
  } catch (err: unknown) {
    notify.fromError(err, t('settings.whatsappAdmin.telegram.registerFailedTitle'))
  } finally {
    isRegisteringTelegramWebhook.value = false
  }
}

const isSystemConfigured = computed(() =>
  Boolean(
    props.envStatus?.whatsapp_verify_token
    || props.envStatus?.whatsapp_app_secret
    || props.envStatus?.whatsapp_access_token
    || props.secretStatus?.whatsapp_app_secret
    || props.secretStatus?.whatsapp_access_token
    || settings.value.whatsapp_verify_token
  )
)

const advancedItems = computed(() => [
  {
    label: t('settings.whatsappAdmin.advancedTitle'),
    icon: 'i-lucide-sliders-horizontal'
  }
])

const whatsappWebhookUrl = computed(() => {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/whatsapp`
  }
  return '/api/sync/whatsapp'
})

const copyWhatsappWebhookUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(whatsappWebhookUrl.value)
    notify.success(t('settings.integrations.toast.copiedTitle'), t('settings.integrations.toast.whatsappUrlCopied'))
  }
}

const generateWhatsappVerifyToken = () => {
  const bytes = new Uint8Array(18)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  }
  const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  settings.value.whatsapp_verify_token = `waylog_wa_${token}`
  notify.success(t('settings.integrations.toast.tokenGeneratedTitle'), t('settings.integrations.toast.tokenGeneratedDesc'))
}
</script>
