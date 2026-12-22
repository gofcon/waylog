<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.integrations.syncWebhook.cardTitle')"
    icon="i-lucide-webhook"
    icon-class="text-primary"
    divided
    :ui="{ body: 'text-xs' }"
  >
    <template #actions>
      <UBadge
        v-if="isGsync && webhook?.configured"
        color="success"
        variant="subtle"
        size="sm"
        icon="i-lucide-link"
      >
        {{ $t('settings.integrations.syncWebhook.gsyncBadge') }}
      </UBadge>
      <USwitch
        v-else-if="webhook?.configured"
        :model-value="webhook.enabled"
        size="sm"
        :disabled="isSaving"
        :aria-label="$t('settings.integrations.syncWebhook.enabledLabel')"
        @update:model-value="(enabled: boolean) => save({ enabled }, enabled ? 'enabled' : 'paused')"
      />
    </template>

    <GLoading v-if="pending && !webhook" variant="inline" size="xs" />

    <GBlockSettingRow
      v-else-if="!webhook?.configured"
      :label="$t('settings.integrations.syncWebhook.createLabel')"
      :description="$t('settings.integrations.syncWebhook.createDesc')"
      icon="i-lucide-key-round"
      :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <UButton
        size="sm"
        variant="soft"
        icon="i-lucide-plus"
        :loading="isSaving"
        @click="save({ enabled: true }, 'created')"
      >
        {{ $t('settings.integrations.syncWebhook.createButton') }}
      </UButton>
    </GBlockSettingRow>

    <div v-else class="space-y-3 py-3">
      <UAlert
        v-if="isGsync"
        color="neutral"
        variant="subtle"
        icon="i-lucide-link"
        :description="$t('settings.integrations.syncWebhook.gsyncManaged')"
      />
      <p v-else class="text-[11px] text-muted">
        {{ $t('settings.integrations.syncWebhook.manualHint') }}
      </p>
      <UFormField
        :label="$t('settings.integrations.syncWebhook.urlLabel')"
        :help="$t('settings.integrations.syncWebhook.urlHelp')"
        size="xs"
      >
        <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-1.5">
          <UInput
            :model-value="webhookUrl"
            readonly
            size="sm"
            class="flex-1 font-mono"
            :ui="{ base: 'text-[11px] text-toned select-all' }"
          />
          <div class="flex items-center gap-1 shrink-0">
            <UButton
              size="xs"
              color="neutral"
              variant="subtle"
              icon="i-lucide-copy"
              @click="copyUrl"
            >
              {{ $t('settings.integrations.copy') }}
            </UButton>
            <UButton
              size="xs"
              variant="soft"
              icon="i-lucide-play"
              :loading="isTesting"
              :disabled="!webhook.enabled"
              @click="runTest"
            >
              {{ $t('settings.integrations.syncWebhook.testButton') }}
            </UButton>
            <UButton
              v-if="!isGsync"
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-refresh-cw"
              :loading="isSaving"
              @click="regenerate"
            >
              {{ $t('settings.integrations.syncWebhook.regenerateButton') }}
            </UButton>
            <UButton
              v-if="!isGsync"
              size="xs"
              color="error"
              variant="soft"
              icon="i-lucide-trash-2"
              :loading="isSaving"
              @click="remove"
            >
              {{ $t('settings.integrations.syncWebhook.deleteButton') }}
            </UButton>
          </div>
        </div>
      </UFormField>

      <p v-if="!isGsync" class="text-[11px] text-muted">
        {{ $t('settings.integrations.syncWebhook.sourceHint') }}
      </p>

      <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
        <template v-if="webhook.lastReceivedAt">
          <span>{{ $t('settings.integrations.syncWebhook.lastReceived') }}</span>
          <GTime :value="webhook.lastReceivedAt" />
          <UBadge color="neutral" variant="subtle" size="sm">
            {{ $t('settings.integrations.syncWebhook.receivedCount', { count: f.number(webhook.receivedCount) }) }}
          </UBadge>
          <UBadge
            v-if="webhook.running"
            color="info"
            variant="subtle"
            size="sm"
          >
            {{ $t('settings.integrations.syncWebhook.running') }}
          </UBadge>
          <UBadge
            v-for="step in lastSteps"
            :key="step.source"
            :color="step.color"
            variant="subtle"
            size="sm"
          >
            {{ step.label }}
          </UBadge>
        </template>
        <span v-else>{{ $t('settings.integrations.syncWebhook.neverReceived') }}</span>
      </div>
    </div>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { SyncWebhookState } from '#shared/types/domain'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()
// gsync 로 연결했으면 이 주소는 gsync 에 등록돼 있음: 재발급 · 삭제 · 끄기를 막음 (서버도 막음)
const { mode } = useUserStorage()
const isGsync = computed(() => mode.value === 'gsync')

const { data: webhook, pending, refresh } = useLazyFetch<SyncWebhookState>('/api/user/sync-webhook', {
  key: 'waylog-user-sync-webhook'
})

// 뒤에서 실행 중이면 끝날 때까지 결과를 다시 확인
let refreshTimer: ReturnType<typeof setTimeout> | undefined
watch(webhook, (state) => {
  clearTimeout(refreshTimer)
  if (state?.running) refreshTimer = setTimeout(() => refresh(), 3000)
})
onBeforeUnmount(() => clearTimeout(refreshTimer))

const isSaving = ref(false)
const isTesting = ref(false)

const webhookUrl = computed(() =>
  webhook.value?.token ? `${window.location.origin}/api/hooks/sync?token=${webhook.value.token}` : ''
)

const STATUS_COLORS = { ok: 'success', skipped: 'neutral', waiting: 'info', failed: 'error' } as const
const lastSteps = computed(() =>
  (['test', 'gps', 'timeline', 'photos'] as const).flatMap((source) => {
    const step = webhook.value?.lastResult?.[source]
    if (!step) return []
    return [{
      source,
      color: STATUS_COLORS[step.status],
      label: t('settings.integrations.syncWebhook.stepLabel', {
        source: t(`settings.integrations.syncWebhook.sources.${source}`),
        status: t(`settings.integrations.syncWebhook.status.${source === 'test' ? 'received' : step.status}`, { count: f.number(step.count ?? 0) })
      })
    }]
  })
)

const save = async (body: { enabled?: boolean, regenerate?: boolean }, toastKey: 'created' | 'enabled' | 'paused' | 'regenerated') => {
  isSaving.value = true
  try {
    webhook.value = await $fetch<SyncWebhookState>('/api/user/sync-webhook', { method: 'PUT', body })
    notify.success(t(`settings.integrations.syncWebhook.toast.${toastKey}`))
  } catch (err) {
    notify.fromError(err, t('settings.integrations.syncWebhook.toast.saveFailed'))
  } finally {
    isSaving.value = false
  }
}

const regenerate = async () => {
  const ok = await confirm({
    title: t('settings.integrations.syncWebhook.confirm.regenerateTitle'),
    description: t('settings.integrations.syncWebhook.confirm.regenerateMessage'),
    confirmLabel: t('settings.integrations.syncWebhook.regenerateButton'),
    color: 'warning'
  })
  if (ok) await save({ regenerate: true }, 'regenerated')
}

const remove = async () => {
  const ok = await confirm({
    title: t('settings.integrations.syncWebhook.confirm.deleteTitle'),
    description: t('settings.integrations.syncWebhook.confirm.deleteMessage'),
    confirmLabel: t('settings.integrations.syncWebhook.deleteButton'),
    color: 'error'
  })
  if (!ok) return
  isSaving.value = true
  try {
    webhook.value = await $fetch<SyncWebhookState>('/api/user/sync-webhook', { method: 'DELETE' })
    notify.success(t('settings.integrations.syncWebhook.toast.deleted'))
  } catch (err) {
    notify.fromError(err, t('settings.integrations.syncWebhook.toast.saveFailed'))
  } finally {
    isSaving.value = false
  }
}

const copyUrl = async () => {
  try {
    await navigator.clipboard.writeText(webhookUrl.value)
    notify.success(t('settings.integrations.toast.copiedTitle'))
  } catch (err) {
    notify.fromError(err)
  }
}

const runTest = async () => {
  isTesting.value = true
  try {
    // 시험 알림: 연결만 확인하고 동기화는 실행하지 않음
    await $fetch(webhookUrl.value, { method: 'POST', body: { event: 'test' } })
    notify.success(t('settings.integrations.syncWebhook.toast.tested'))
  } catch (err) {
    notify.fromError(err, t('settings.integrations.syncWebhook.toast.testFailed'))
  } finally {
    isTesting.value = false
    await refresh()
  }
}
</script>
