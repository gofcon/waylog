<template>
  <GBlockSection
    :title="$t('settings.relay.title')"
    :tooltip="$t('settings.relay.description')"
    icon="i-lucide-satellite"
    icon-class="text-warning-500"
    variant="plain"
    :ui="{ title: 'text-xl', header: 'pb-3 border-b border-default', body: 'gap-6' }"
  >
    <template #actions>
      <UButton
        color="primary"
        size="sm"
        icon="i-lucide-check"
        :loading="isSaving"
        @click="emit('save')"
      >
        {{ $t('settings.relay.save') }}
      </UButton>
    </template>

    <!-- 결과 메시지 알림 배너 (연결 테스트용) -->
    <UAlert
      v-if="relayMsg"
      :color="relayMsgSuccess ? 'primary' : 'error'"
      variant="subtle"
      :icon="relayMsgSuccess ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'"
      :description="relayMsg"
      :close="{ 'aria-label': $t('settings.relay.closeMessage') }"
      @update:open="relayMsg = ''"
    />

    <!-- Vercel / 클라우드 직접 OwnTracks HTTP 수신 (관리자 전용) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.relay.direct.title')"
      :tooltip="$t('settings.relay.sectionDesc')"
      icon="i-lucide-cloud"
      icon-class="text-primary"
      :ui="{ body: 'space-y-3 text-xs' }"
    >
      <template #actions>
        <UBadge color="primary" variant="subtle" size="sm">
          {{ $t('settings.relay.direct.noServerBadge') }}
        </UBadge>
      </template>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <UFormField :label="$t('settings.relay.direct.urlLabel')" size="xs">
          <div class="flex items-center gap-1.5">
            <UInput
              :model-value="owntracksDirectUrl"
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
              @click="copyOwntracksUrl"
            >
              {{ $t('settings.relay.copy') }}
            </UButton>
          </div>
        </UFormField>

        <UFormField :label="$t('settings.relay.direct.tokenLabel')" size="xs">
          <UInput
            v-model="settings.owntracks_ingest_token"
            size="sm"
            class="w-full font-mono"
            :ui="{ base: 'text-[11px]' }"
            :disabled="!settings.owntracks_shared_token_enabled"
          />
        </UFormField>

        <UFormField
          :label="$t('settings.relay.direct.sharedTokenEnabledLabel')"
          :description="$t('settings.relay.direct.sharedTokenEnabledHint')"
          size="xs"
        >
          <USwitch v-model="settings.owntracks_shared_token_enabled" />
        </UFormField>
      </div>

      <i18n-t keypath="settings.relay.direct.hint" tag="p" class="text-[11px] text-muted">
        <template #path>
          <strong>{{ $t('settings.relay.direct.hintPath') }}</strong>
        </template>
        <template #table>
          <code>owntracks_points</code>
        </template>
      </i18n-t>
    </GBlockSection>

    <!-- OCI 24시 중계기 (선택 — 현재 숨김 처리) -->
    <GBlockSection
      v-if="false"
      variant="card"
      as="h3"
      :title="$t('settings.relay.oci.title')"
      icon="i-lucide-server"
      icon-class="text-warning-500"
      :ui="{ body: 'space-y-3 text-xs' }"
    >
      <template #actions>
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-wifi"
          :loading="isTestingRelay"
          @click="testRelayConnection"
        >
          {{ $t('settings.relay.oci.testButton') }}
        </UButton>
      </template>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <UFormField :label="$t('settings.relay.oci.urlLabel')" size="xs">
          <UInput
            v-model="settings.relay_url"
            :placeholder="$t('settings.relay.oci.urlPlaceholder')"
            size="sm"
            class="w-full font-mono"
          />
        </UFormField>

        <UFormField :label="$t('settings.relay.oci.tokenLabel')" size="xs">
          <template v-if="secretStatus.relay_token" #hint>
            <UBadge color="primary" variant="subtle" size="xs">
              {{ envStatus.relay_token ? $t('settings.relay.oci.envConfigured') : $t('settings.relay.oci.savedProtected') }}
            </UBadge>
          </template>
          <UInput
            v-model="settings.relay_token"
            type="password"
            :placeholder="secretStatus.relay_token ? $t('settings.relay.oci.tokenPlaceholderSaved') : $t('settings.relay.oci.tokenPlaceholderEmpty')"
            size="sm"
            class="w-full font-mono"
          />
        </UFormField>
      </div>
    </GBlockSection>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { EnvStatusState, SecretStatusState, SettingsFormState } from '#shared/types/domain'

const settings = defineModel<SettingsFormState>('settings', { required: true })

defineProps<{
  secretStatus: SecretStatusState
  envStatus: EnvStatusState
  isSaving?: boolean
}>()

const emit = defineEmits<{
  save: []
}>()

const { t } = useI18n()
const notify = useNotify()

const isTestingRelay = ref(false)
const relayMsg = ref('')
const relayMsgSuccess = ref(true)

const owntracksDirectUrl = computed(() => {
  const token = settings.value.owntracks_ingest_token || ''
  const suffix = token ? `/api/owntracks/push?token=${token}` : '/api/owntracks/push'
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${suffix}`
  }
  return suffix
})

const copyOwntracksUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(owntracksDirectUrl.value)
    notify.success(t('settings.relay.toast.copiedTitle'), t('settings.relay.toast.owntracksUrlCopied'))
  }
}

const testRelayConnection = async () => {
  isTestingRelay.value = true
  relayMsg.value = ''
  try {
    const res = await $fetch<{ success: boolean, message: string, totalPoints?: number }>('/api/sync/relay-test', {
      method: 'POST',
      body: {
        url: settings.value.relay_url,
        token: settings.value.relay_token
      }
    })
    relayMsgSuccess.value = res.success
    relayMsg.value = res.message
    if (res.success) {
      notify.success(t('settings.relay.toast.relayConnectedTitle'), res.message)
    } else {
      notify.error(t('settings.relay.toast.relayFailedTitle'), res.message)
    }
  } catch (err) {
    relayMsgSuccess.value = false
    relayMsg.value = toErrorMessage(err, t('settings.relay.toast.relayFailedFallback')) || t('settings.relay.toast.relayFailedFallback')
    notify.error(t('settings.relay.toast.relayFailedTitle'), relayMsg.value)
  } finally {
    isTestingRelay.value = false
  }
}
</script>
