<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.exportApi.title')"
      :tooltip="$t('settings.exportApi.description')"
      icon="i-lucide-share-2"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <UBadge
          :color="keyState?.configured ? 'success' : 'neutral'"
          variant="subtle"
          size="sm"
        >
          {{ keyState?.configured ? $t('settings.exportApi.status.ready') : $t('settings.exportApi.status.noKey') }}
        </UBadge>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <!-- 1. API 키 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.exportApi.key.title')"
      :tooltip="$t('settings.exportApi.key.tooltip')"
      icon="i-lucide-key-round"
      icon-class="text-primary"
      :ui="{ body: 'flex flex-col gap-3 text-xs' }"
    >
      <GLoading v-if="keyPending && !keyState" variant="inline" size="xs" />

      <template v-else>
        <!-- 새로 받은 키: 이 화면에서 한 번만 보임 -->
        <template v-if="newToken">
          <UAlert
            color="warning"
            variant="subtle"
            icon="i-lucide-triangle-alert"
            :title="$t('settings.exportApi.key.newTitle')"
            :description="$t('settings.exportApi.key.newDesc')"
          />
          <UFieldGroup size="sm" class="w-full">
            <UInput
              :model-value="newToken"
              readonly
              class="flex-1 min-w-0"
              :ui="{ base: 'font-mono text-[11px] select-all' }"
            />
            <UButton
              color="neutral"
              variant="subtle"
              icon="i-lucide-copy"
              @click="copy(newToken)"
            >
              {{ $t('settings.exportApi.copy') }}
            </UButton>
          </UFieldGroup>
        </template>

        <div class="flex flex-col lg:flex-row lg:items-center gap-2">
          <p class="flex-1 min-w-0 text-muted">
            <template v-if="keyState?.configured">
              {{ $t('settings.exportApi.key.issued', { hint: keyState.hint }) }}
              <template v-if="keyState.lastUsedAt">
                · {{ $t('settings.exportApi.key.lastUsed') }} <GTime :value="keyState.lastUsedAt" format="dateTime" />
                · {{ $t('settings.exportApi.key.useCount', { count: f.number(keyState.useCount) }) }}
              </template>
              <template v-else>
                · {{ $t('settings.exportApi.key.neverUsed') }}
              </template>
            </template>
            <template v-else>
              {{ $t('settings.exportApi.key.none') }}
            </template>
          </p>
          <div class="flex items-center gap-1.5 shrink-0">
            <UButton
              v-if="!keyState?.configured"
              size="sm"
              icon="i-lucide-plus"
              :loading="isSaving"
              @click="issue"
            >
              {{ $t('settings.exportApi.key.createButton') }}
            </UButton>
            <template v-else>
              <UButton
                size="sm"
                color="neutral"
                variant="outline"
                icon="i-lucide-refresh-cw"
                :loading="isSaving"
                @click="regenerate"
              >
                {{ $t('settings.exportApi.key.regenerateButton') }}
              </UButton>
              <UButton
                size="sm"
                color="error"
                variant="ghost"
                icon="i-lucide-trash-2"
                :loading="isSaving"
                @click="remove"
              >
                {{ $t('settings.exportApi.key.deleteButton') }}
              </UButton>
            </template>
          </div>
        </div>
      </template>
    </GBlockSection>

    <!-- 2. 조건으로 주소 만들기 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.exportApi.builder.title')"
      :tooltip="$t('settings.exportApi.builder.tooltip')"
      icon="i-lucide-sliders-horizontal"
      icon-class="text-primary"
      :ui="{ body: 'flex flex-col gap-3 text-xs' }"
    >
      <UFormField :label="$t('settings.exportApi.builder.rangeLabel')" size="xs">
        <URadioGroup
          v-model="form.rangeMode"
          :items="rangeItems"
          orientation="horizontal"
          size="sm"
          :ui="{ fieldset: 'flex-wrap gap-x-4 gap-y-1' }"
        />
      </UFormField>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <UFormField v-if="form.rangeMode === 'days'" :label="$t('settings.exportApi.builder.daysLabel')" size="xs">
          <UInput
            v-model.number="form.days"
            type="number"
            min="1"
            max="366"
            size="sm"
            class="w-full"
          />
        </UFormField>
        <template v-if="form.rangeMode === 'range'">
          <UFormField :label="$t('settings.exportApi.builder.fromLabel')" size="xs">
            <UInput
              v-model="form.from"
              type="date"
              size="sm"
              class="w-full"
            />
          </UFormField>
          <UFormField :label="$t('settings.exportApi.builder.toLabel')" size="xs">
            <UInput
              v-model="form.to"
              type="date"
              size="sm"
              class="w-full"
            />
          </UFormField>
        </template>
        <UFormField
          v-if="form.rangeMode === 'after'"
          :label="$t('settings.exportApi.builder.afterLabel')"
          :help="$t('settings.exportApi.builder.afterHelp')"
          size="xs"
        >
          <UInput
            v-model.number="form.after"
            type="number"
            min="0"
            size="sm"
            class="w-full"
          />
        </UFormField>

        <UFormField :label="$t('settings.exportApi.builder.deviceLabel')" size="xs">
          <USelectMenu
            v-model="form.devices"
            :items="deviceItems"
            value-key="value"
            multiple
            :placeholder="$t('settings.exportApi.builder.deviceAll')"
            size="sm"
            class="w-full"
          />
        </UFormField>
        <UFormField :label="$t('settings.exportApi.builder.accuracyLabel')" size="xs">
          <UInput
            v-model.number="form.maxAccuracy"
            type="number"
            min="1"
            :placeholder="$t('settings.exportApi.builder.accuracyPlaceholder')"
            size="sm"
            class="w-full"
          />
        </UFormField>
        <UFormField :label="$t('settings.exportApi.builder.formatLabel')" size="xs">
          <USelect
            v-model="form.format"
            :items="formatItems"
            size="sm"
            class="w-full"
          />
        </UFormField>
        <UFormField :label="$t('settings.exportApi.builder.limitLabel')" size="xs">
          <UInput
            v-model.number="form.limit"
            type="number"
            min="1"
            max="5000"
            size="sm"
            class="w-full"
          />
        </UFormField>
      </div>

      <UFormField :label="$t('settings.exportApi.builder.urlLabel')" :help="$t('settings.exportApi.builder.urlHelp')" size="xs">
        <UFieldGroup size="sm" class="w-full">
          <UInput
            :model-value="exportUrl"
            readonly
            class="flex-1 min-w-0"
            :ui="{ base: 'font-mono text-[11px] text-toned select-all' }"
          />
          <UButton
            color="neutral"
            variant="subtle"
            icon="i-lucide-copy"
            @click="copy(exportUrl)"
          >
            {{ $t('settings.exportApi.copy') }}
          </UButton>
        </UFieldGroup>
      </UFormField>

      <UFormField :label="$t('settings.exportApi.builder.curlLabel')" size="xs">
        <pre class="font-mono text-[11px] text-toned bg-muted rounded-md p-2 whitespace-pre-wrap break-all">{{ curlExample }}</pre>
      </UFormField>

      <template #footer>
        <p v-if="preview" class="flex-1 min-w-0 text-[11px] text-muted">
          {{ $t('settings.exportApi.builder.previewResult', { count: f.number(preview.count), next: preview.next ?? '-' }) }}
          <template v-if="preview.hasMore">
            · {{ $t('settings.exportApi.builder.previewMore') }}
          </template>
        </p>
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-eye"
          :loading="isPreviewing"
          @click="runPreview"
        >
          {{ $t('settings.exportApi.builder.previewButton') }}
        </UButton>
        <UButton
          size="sm"
          variant="soft"
          icon="i-lucide-download"
          :to="exportPath"
          target="_blank"
          external
        >
          {{ $t('settings.exportApi.builder.openButton') }}
        </UButton>
      </template>
    </GBlockSection>

    <!-- 3. 조건 안내 (받는 앱을 만드는 사람용) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.exportApi.params.title')"
      :tooltip="$t('settings.exportApi.params.tooltip')"
      icon="i-lucide-book-open"
      icon-class="text-primary"
      :ui="{ body: 'text-xs' }"
    >
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
        <template v-for="param in PARAM_KEYS" :key="param">
          <dt class="font-mono text-default">
            {{ param }}
          </dt>
          <dd class="text-muted min-w-0">
            {{ $t(`settings.exportApi.params.items.${param}`) }}
          </dd>
        </template>
      </dl>
      <p class="mt-3 text-[11px] text-muted">
        {{ $t('settings.exportApi.params.paging') }}
      </p>
    </GBlockSection>
  </UContainer>
</template>

<script setup lang="ts">
import { EXPORT_FORMATS, type ExportFormat } from '#shared/schemas/export'
import type { DevicesApiResponse, ExportKeyState } from '#shared/types/domain'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()

const { data: keyState, pending: keyPending } = useLazyFetch<ExportKeyState>('/api/user/export-key', {
  key: 'waylog-user-export-key'
})
const { data: devicesData } = useLazyFetch<DevicesApiResponse>('/api/user/devices', {
  key: 'waylog-user-devices'
})

// ── API 키 (발급한 키는 이 화면에서 한 번만 보임)
const newToken = ref('')
const isSaving = ref(false)

const issue = async () => {
  isSaving.value = true
  try {
    const res = await $fetch<ExportKeyState & { token: string }>('/api/user/export-key', { method: 'POST' })
    newToken.value = res.token
    keyState.value = { configured: res.configured, hint: res.hint, createdAt: res.createdAt, lastUsedAt: res.lastUsedAt, useCount: res.useCount }
    notify.success(t('settings.exportApi.toast.issued'))
  } catch (err) {
    notify.fromError(err, t('settings.exportApi.toast.failed'))
  } finally {
    isSaving.value = false
  }
}

const regenerate = async () => {
  const ok = await confirm({
    title: t('settings.exportApi.confirm.regenerateTitle'),
    description: t('settings.exportApi.confirm.regenerateMessage'),
    confirmLabel: t('settings.exportApi.key.regenerateButton'),
    color: 'warning'
  })
  if (ok) await issue()
}

const remove = async () => {
  const ok = await confirm({
    title: t('settings.exportApi.confirm.deleteTitle'),
    description: t('settings.exportApi.confirm.deleteMessage'),
    confirmLabel: t('settings.exportApi.key.deleteButton'),
    destructive: true
  })
  if (!ok) return
  isSaving.value = true
  try {
    keyState.value = await $fetch<ExportKeyState>('/api/user/export-key', { method: 'DELETE' })
    newToken.value = ''
    notify.success(t('settings.exportApi.toast.deleted'))
  } catch (err) {
    notify.fromError(err, t('settings.exportApi.toast.failed'))
  } finally {
    isSaving.value = false
  }
}

// ── 조건 → 주소
type RangeMode = 'today' | 'days' | 'range' | 'after'
const form = reactive({
  rangeMode: 'today' as RangeMode,
  days: 7,
  from: '',
  to: '',
  after: 0,
  devices: [] as string[],
  maxAccuracy: undefined as number | undefined,
  format: 'json' as ExportFormat,
  limit: 1000
})

const rangeItems = computed(() => (['today', 'days', 'range', 'after'] as const).map(value => ({
  value,
  label: t(`settings.exportApi.builder.range.${value}`)
})))
const formatItems = EXPORT_FORMATS.map(value => ({ value, label: value.toUpperCase() }))
const deviceItems = computed(() => (devicesData.value?.myDevices || []).map(d => ({ value: d.id, label: d.device_name })))

const PARAM_KEYS = ['from', 'to', 'days', 'after', 'device', 'maxAccuracy', 'format', 'limit', 'tz'] as const

const buildPath = (overrides: Record<string, string> = {}) => {
  const params = new URLSearchParams()
  if (form.rangeMode === 'days' && form.days) params.set('days', String(form.days))
  if (form.rangeMode === 'range') {
    if (form.from) params.set('from', form.from)
    if (form.to) params.set('to', form.to)
  }
  if (form.rangeMode === 'after') params.set('after', String(form.after || 0))
  if (form.devices.length) params.set('device', form.devices.join(','))
  if (form.maxAccuracy) params.set('maxAccuracy', String(form.maxAccuracy))
  params.set('format', form.format)
  if (form.limit && form.limit !== 1000) params.set('limit', String(form.limit))
  for (const [k, v] of Object.entries(overrides)) params.set(k, v)
  return `/api/export/locations?${params.toString()}`
}

const origin = computed(() => (import.meta.client ? window.location.origin : ''))
const exportPath = computed(() => buildPath())
const exportUrl = computed(() => `${origin.value}${exportPath.value}`)
const curlExample = computed(() => `curl -H "Authorization: Bearer <API_KEY>" "${exportUrl.value}"`)

// 미리보기: 로그인 세션으로 같은 조건을 JSON 으로 받아 개수만 보여 줌
const preview = ref<{ count: number, hasMore: boolean, next: number | null } | null>(null)
const isPreviewing = ref(false)
watch(form, () => {
  preview.value = null
})
const runPreview = async () => {
  isPreviewing.value = true
  try {
    preview.value = await $fetch<{ count: number, hasMore: boolean, next: number | null }>(buildPath({ format: 'json' }))
  } catch (err) {
    notify.fromError(err, t('settings.exportApi.toast.previewFailed'))
  } finally {
    isPreviewing.value = false
  }
}

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    notify.success(t('settings.exportApi.toast.copied'))
  } catch (err) {
    notify.fromError(err)
  }
}
</script>
