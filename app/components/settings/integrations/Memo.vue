<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.integrations.personalMemo.title')"
    :tooltip="$t('settings.integrations.personalMemo.description')"
    icon="i-lucide-message-square-text"
    icon-class="text-primary-600 dark:text-primary-400"
    divided
    :ui="{ body: 'text-xs' }"
  >
    <template #actions>
      <div class="flex items-center gap-1.5 flex-wrap">
        <UTabs
          v-model="activeMemoChannelTab"
          :items="memoChannelTabs"
          :content="false"
          size="xs"
        />
      </div>
    </template>

    <!-- A. Telegram 탭 -->
    <template v-if="activeMemoChannelTab === 'telegram'">
      <div v-if="tgLinkPending" class="py-3">
        <GLoading
          variant="inline"
          size="xs"
          :label="$t('settings.integrations.personalMemo.telegram.loading')"
        />
      </div>

      <template v-else>
        <!-- 시스템 미설정 안내 -->
        <div v-if="!tgLink.systemConfigured" class="py-3">
          <UAlert
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            :title="$t('settings.integrations.personalMemo.telegram.systemNotReadyTitle')"
            :description="$t('settings.integrations.personalMemo.telegram.systemNotReadyDesc')"
          >
            <template v-if="isAdmin" #actions>
              <UButton
                size="xs"
                color="primary"
                variant="soft"
                icon="i-lucide-settings"
                @click="emit('goToWhatsappAdmin')"
              >
                {{ $t('settings.integrations.whatsappPersonal.goToAdminButton') }}
              </UButton>
            </template>
          </UAlert>
        </div>

        <!-- 미로그인 안내 -->
        <div v-if="!tgLink.isAuthenticated" class="py-3">
          <UAlert
            color="warning"
            variant="subtle"
            icon="i-lucide-log-in"
            :description="$t('settings.integrations.personalMemo.telegram.loginRequiredDesc')"
          />
        </div>

        <!-- 로그인 사용자: 1) 수신 사용 스위치 행, 2) 텔레그램 봇 연결 행 -->
        <template v-else>
          <GBlockSettingRow
            :label="$t('settings.integrations.personalMemo.telegram.enableLabel')"
            :description="$t('settings.integrations.personalMemo.telegram.enableDesc')"
            icon="i-lucide-send"
            :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
          >
            <div class="flex items-center gap-2">
              <UBadge
                v-if="tgLink.linked"
                :color="tgLink.enabled ? 'success' : 'warning'"
                variant="soft"
                size="xs"
              >
                {{ tgLink.enabled ? $t('settings.integrations.whatsappPersonal.activeBadge') : $t('settings.integrations.whatsappPersonal.pausedBadge') }}
              </UBadge>
              <USwitch
                :model-value="tgLink.enabled"
                color="primary"
                :disabled="isSavingTgLink"
                @update:model-value="handleTgToggle"
              />
            </div>
          </GBlockSettingRow>

          <div class="py-3 space-y-2.5">
            <GBlockSettingRow
              :label="$t('settings.integrations.personalMemo.telegram.connectRowLabel')"
              :description="tgLink.linked
                ? $t('settings.integrations.personalMemo.telegram.connectedDesc', { target: tgLink.telegramUsername ? `@${tgLink.telegramUsername}` : (tgLink.telegramFirstName || tgLink.chatId) })
                : $t('settings.integrations.personalMemo.telegram.connectRowDesc')"
              icon="i-lucide-bot"
              :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
            >
              <div class="flex flex-wrap items-center justify-end gap-1.5">
                <UButton
                  v-if="telegramBotDeepLink"
                  :to="telegramBotDeepLink"
                  target="_blank"
                  external
                  size="sm"
                  color="primary"
                  variant="soft"
                  icon="i-lucide-external-link"
                >
                  {{ $t('settings.integrations.personalMemo.telegram.openBotButton') }}
                </UButton>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-refresh-cw"
                  :loading="tgLinkPending"
                  @click="refreshTgLink()"
                >
                  {{ $t('settings.integrations.personalMemo.telegram.checkStatusButton') }}
                </UButton>
                <UButton
                  v-if="tgLink.linked"
                  size="xs"
                  color="error"
                  variant="soft"
                  icon="i-lucide-unlink"
                  :loading="isDeletingTgLink"
                  @click="unlinkUserTelegram"
                >
                  {{ $t('settings.integrations.whatsappPersonal.unlinkButton') }}
                </UButton>
              </div>
            </GBlockSettingRow>

            <UFormField
              v-if="tgLink.linkCode"
              :label="$t('settings.integrations.personalMemo.telegram.startCommandLabel')"
              :help="$t('settings.integrations.personalMemo.telegram.startCommandHelp')"
              size="xs"
            >
              <div class="flex items-center gap-1.5">
                <UInput
                  :model-value="`/start ${tgLink.linkCode}`"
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
                  @click="copyTelegramStartCommand"
                >
                  {{ $t('settings.integrations.copy') }}
                </UButton>
              </div>
            </UFormField>

            <UAlert
              color="neutral"
              variant="soft"
              icon="i-lucide-info"
              :ui="{ root: 'p-2.5', description: 'text-[11px] text-muted' }"
              :description="$t('settings.integrations.personalMemo.telegram.usageHint')"
            />
          </div>
        </template>
      </template>
    </template>

    <!-- B. WhatsApp 탭 -->
    <template v-else>
      <div v-if="waLinkPending" class="py-3">
        <GLoading
          variant="inline"
          size="xs"
          :label="$t('settings.integrations.whatsappPersonal.loading')"
        />
      </div>

      <template v-else>
        <!-- 시스템 미설정 안내 -->
        <div v-if="!waLink.systemConfigured" class="py-3">
          <UAlert
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            :title="$t('settings.integrations.whatsappPersonal.systemNotReadyTitle')"
            :description="$t('settings.integrations.whatsappPersonal.systemNotReadyDesc')"
          >
            <template v-if="isAdmin" #actions>
              <UButton
                size="xs"
                color="primary"
                variant="soft"
                icon="i-lucide-settings"
                @click="emit('goToWhatsappAdmin')"
              >
                {{ $t('settings.integrations.whatsappPersonal.goToAdminButton') }}
              </UButton>
            </template>
          </UAlert>
        </div>

        <!-- 미로그인 안내 -->
        <div v-if="!waLink.isAuthenticated" class="py-3">
          <UAlert
            color="warning"
            variant="subtle"
            icon="i-lucide-log-in"
            :description="$t('settings.integrations.whatsappPersonal.loginRequiredDesc')"
          />
        </div>

        <!-- 로그인 사용자: 1) 수신 사용 스위치 행, 2) 번호 연결 행 -->
        <template v-else>
          <GBlockSettingRow
            :label="$t('settings.integrations.whatsappPersonal.enableLabel')"
            :description="$t('settings.integrations.whatsappPersonal.enableDesc')"
            icon="i-lucide-message-circle"
            :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
          >
            <div class="flex items-center gap-2">
              <UBadge
                v-if="waLink.linked"
                :color="waLink.enabled ? 'success' : 'warning'"
                variant="soft"
                size="xs"
              >
                {{ waLink.enabled ? $t('settings.integrations.whatsappPersonal.activeBadge') : $t('settings.integrations.whatsappPersonal.pausedBadge') }}
              </UBadge>
              <USwitch
                :model-value="waEnabledInput"
                color="primary"
                :disabled="isSavingWaLink"
                @update:model-value="handleWaToggle"
              />
            </div>
          </GBlockSettingRow>

          <div class="py-3 space-y-2.5">
            <div
              v-if="waLink.businessNumber"
              class="flex flex-col lg:flex-row lg:items-center justify-between gap-2 p-3 rounded-xl bg-muted/50 border border-default"
            >
              <div class="space-y-0.5 min-w-0">
                <p class="text-[11px] font-medium text-muted">
                  {{ $t('settings.integrations.whatsappPersonal.receiverNumberLabel') }}
                </p>
                <p class="font-mono font-bold text-highlighted">
                  {{ waLink.businessNumber }}
                </p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <UButton
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-copy"
                  @click="copyBusinessNumber"
                >
                  {{ $t('settings.integrations.copy') }}
                </UButton>
                <UButton
                  v-if="waMeUrl"
                  :to="waMeUrl"
                  target="_blank"
                  external
                  size="xs"
                  color="primary"
                  variant="soft"
                  icon="i-lucide-external-link"
                >
                  {{ $t('settings.integrations.whatsappPersonal.openWhatsAppButton') }}
                </UButton>
              </div>
            </div>

            <UFormField
              :label="$t('settings.integrations.whatsappPersonal.phoneLabel')"
              :help="$t('settings.integrations.whatsappPersonal.phoneHelp')"
              size="xs"
            >
              <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
                <UInput
                  v-model="waPhoneInput"
                  icon="i-lucide-phone"
                  size="sm"
                  class="flex-1 font-mono"
                  :placeholder="$t('settings.integrations.whatsappPersonal.phonePlaceholder')"
                  @keyup.enter="saveUserWhatsApp()"
                />
                <div class="flex items-center gap-1.5">
                  <UButton
                    size="sm"
                    color="primary"
                    icon="i-lucide-check"
                    :loading="isSavingWaLink"
                    :disabled="!waPhoneInput.trim()"
                    @click="saveUserWhatsApp()"
                  >
                    {{ waLink.linked ? $t('settings.integrations.whatsappPersonal.updateButton') : $t('settings.integrations.whatsappPersonal.connectButton') }}
                  </UButton>
                  <UButton
                    v-if="waLink.linked"
                    size="sm"
                    color="error"
                    variant="soft"
                    icon="i-lucide-unlink"
                    :loading="isDeletingWaLink"
                    @click="unlinkUserWhatsApp"
                  >
                    {{ $t('settings.integrations.whatsappPersonal.unlinkButton') }}
                  </UButton>
                </div>
              </div>
            </UFormField>

            <UAlert
              color="neutral"
              variant="soft"
              icon="i-lucide-info"
              :ui="{ root: 'p-2.5', description: 'text-[11px] text-muted' }"
              :description="$t('settings.integrations.whatsappPersonal.usageHint')"
            />
          </div>
        </template>
      </template>
    </template>
  </GBlockSection>
</template>

<script setup lang="ts">
import type {
  UserTelegramLinkState,
  UserWhatsAppLinkState
} from '#shared/types/domain'

defineProps<{
  isAdmin?: boolean
}>()

const emit = defineEmits<{
  goToWhatsappAdmin: []
}>()

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()

const activeMemoChannelTab = ref<'telegram' | 'whatsapp'>('telegram')
const memoChannelTabs = computed<{ value: 'telegram' | 'whatsapp', label: string }[]>(() => [
  { value: 'telegram', label: t('settings.integrations.personalMemo.tabs.telegram') },
  { value: 'whatsapp', label: t('settings.integrations.personalMemo.tabs.whatsapp') }
])

const EMPTY_TG_LINK: UserTelegramLinkState = {
  isAuthenticated: false,
  systemConfigured: false,
  botUsername: '',
  linked: false,
  chatId: '',
  telegramUsername: '',
  telegramFirstName: '',
  linkCode: '',
  enabled: false,
  updatedAt: null
}

const {
  data: tgLinkData,
  pending: tgLinkPending,
  refresh: refreshTgLink
} = useLazyFetch<UserTelegramLinkState>('/api/user/telegram', {
  key: 'waylog-user-telegram'
})

const tgLink = computed<UserTelegramLinkState>(() => tgLinkData.value || EMPTY_TG_LINK)
const isSavingTgLink = ref(false)
const isDeletingTgLink = ref(false)

const telegramBotDeepLink = computed(() => {
  const bot = tgLink.value.botUsername?.replace(/^@/, '')
  const code = tgLink.value.linkCode
  if (!bot || !code) return ''
  return `https://t.me/${bot}?start=${encodeURIComponent(code)}`
})

const copyTelegramStartCommand = () => {
  if (navigator.clipboard && tgLink.value.linkCode) {
    navigator.clipboard.writeText(`/start ${tgLink.value.linkCode}`)
    notify.success(
      t('settings.integrations.toast.copiedTitle'),
      t('settings.integrations.personalMemo.telegram.toast.commandCopied')
    )
  }
}

const handleTgToggle = async (nextVal: boolean) => {
  isSavingTgLink.value = true
  try {
    await $fetch('/api/user/telegram', {
      method: 'PUT',
      body: { enabled: nextVal }
    })
    await refreshTgLink()
    notify.success(
      t('settings.integrations.personalMemo.telegram.toast.saveSuccessTitle'),
      nextVal
        ? t('settings.integrations.personalMemo.telegram.toast.enabledDesc')
        : t('settings.integrations.personalMemo.telegram.toast.pausedDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.personalMemo.telegram.toast.saveFailedTitle'))
  } finally {
    isSavingTgLink.value = false
  }
}

const unlinkUserTelegram = async () => {
  const ok = await confirm({
    title: t('settings.integrations.personalMemo.telegram.confirm.unlinkTitle'),
    message: t('settings.integrations.personalMemo.telegram.confirm.unlinkMessage'),
    confirmLabel: t('settings.integrations.whatsappPersonal.unlinkButton'),
    color: 'error'
  })
  if (!ok) return

  isDeletingTgLink.value = true
  try {
    await $fetch('/api/user/telegram', { method: 'DELETE' })
    await refreshTgLink()
    notify.success(
      t('settings.integrations.personalMemo.telegram.toast.unlinkSuccessTitle'),
      t('settings.integrations.personalMemo.telegram.toast.unlinkSuccessDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.personalMemo.telegram.toast.unlinkFailedTitle'))
  } finally {
    isDeletingTgLink.value = false
  }
}

const EMPTY_WA_LINK: UserWhatsAppLinkState = {
  isAuthenticated: false,
  systemConfigured: false,
  businessNumber: '',
  linked: false,
  phoneNumber: '',
  enabled: false,
  updatedAt: null
}

const {
  data: waLinkData,
  pending: waLinkPending,
  refresh: refreshWaLink
} = useLazyFetch<UserWhatsAppLinkState>('/api/user/whatsapp', {
  key: 'waylog-user-whatsapp'
})

const waLink = computed<UserWhatsAppLinkState>(() => waLinkData.value || EMPTY_WA_LINK)
const waPhoneInput = ref('')
const waEnabledInput = ref(true)
const isSavingWaLink = ref(false)
const isDeletingWaLink = ref(false)

watch(
  waLink,
  (val) => {
    waPhoneInput.value = val.phoneNumber || ''
    waEnabledInput.value = val.linked ? val.enabled : true
  },
  { immediate: true }
)

const waMeUrl = computed(() => {
  const digits = (waLink.value.businessNumber || '').replace(/\D+/g, '')
  return digits ? `https://wa.me/${digits}` : ''
})

const copyBusinessNumber = () => {
  if (navigator.clipboard && waLink.value.businessNumber) {
    navigator.clipboard.writeText(waLink.value.businessNumber)
    notify.success(
      t('settings.integrations.toast.copiedTitle'),
      t('settings.integrations.whatsappPersonal.toast.businessNumberCopied')
    )
  }
}

const saveUserWhatsApp = async (overrideEnabled?: boolean) => {
  const phone = waPhoneInput.value.trim()
  if (!phone) {
    notify.warning(
      t('settings.integrations.whatsappPersonal.toast.phoneRequiredTitle'),
      t('settings.integrations.whatsappPersonal.toast.phoneRequiredDesc')
    )
    return
  }

  const nextEnabled = overrideEnabled !== undefined ? overrideEnabled : waEnabledInput.value
  isSavingWaLink.value = true
  try {
    await $fetch('/api/user/whatsapp', {
      method: 'PUT',
      body: {
        phoneNumber: phone,
        enabled: nextEnabled
      }
    })
    await refreshWaLink()
    notify.success(
      t('settings.integrations.whatsappPersonal.toast.saveSuccessTitle'),
      nextEnabled
        ? t('settings.integrations.whatsappPersonal.toast.saveEnabledDesc')
        : t('settings.integrations.whatsappPersonal.toast.savePausedDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.whatsappPersonal.toast.saveFailedTitle'))
  } finally {
    isSavingWaLink.value = false
  }
}

const handleWaToggle = async (nextVal: boolean) => {
  waEnabledInput.value = nextVal
  if (waLink.value.linked) {
    await saveUserWhatsApp(nextVal)
  }
}

const unlinkUserWhatsApp = async () => {
  const ok = await confirm({
    title: t('settings.integrations.whatsappPersonal.confirm.unlinkTitle'),
    message: t('settings.integrations.whatsappPersonal.confirm.unlinkMessage'),
    confirmLabel: t('settings.integrations.whatsappPersonal.unlinkButton'),
    color: 'error'
  })
  if (!ok) return

  isDeletingWaLink.value = true
  try {
    await $fetch('/api/user/whatsapp', { method: 'DELETE' })
    await refreshWaLink()
    notify.success(
      t('settings.integrations.whatsappPersonal.toast.unlinkSuccessTitle'),
      t('settings.integrations.whatsappPersonal.toast.unlinkSuccessDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.whatsappPersonal.toast.unlinkFailedTitle'))
  } finally {
    isDeletingWaLink.value = false
  }
}
</script>
