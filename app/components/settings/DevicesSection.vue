<template>
  <UContainer as="section" class="space-y-6">
    <GSectionHeader
      :title="$t('settings.devices.registerTitle')"
      :tooltip="$t('settings.devices.detectedSignalsHint')"
      icon="i-lucide-smartphone"
      :actions="headerActions"
    />

    <USeparator />

    <!-- 1. 스마트폰 OwnTracks 기기 식별자 등록 폼 -->
    <GSection variant="card" divided>
      <!-- 중계 서버 실시간 수신 신호 칩 -->
      <GSettingRow
        icon="i-lucide-radio"
        :tooltip="$t('settings.devices.detectedSignalsHint')"
        :ui="{ icon: 'text-primary-500 animate-pulse' }"
        stacked
      >
        <template #label>
          <span>{{ $t('settings.devices.detectedSignalsTitle') }}</span>
          <UBadge
            v-if="detectedSignals.length > 0"
            color="primary"
            variant="subtle"
            size="xs"
            class="ml-1"
          >
            {{ detectedSignals.length }}
          </UBadge>
        </template>

        <GLoading
          v-if="isLoadingSignals && detectedSignals.length === 0"
          variant="inline"
          size="sm"
        />

        <UAlert
          v-else-if="detectedSignals.length === 0"
          color="neutral"
          variant="soft"
          icon="i-lucide-radio"
          :description="$t('settings.devices.noSignalsMessage')"
          class="w-full"
        />

        <div v-else class="flex flex-wrap items-center gap-2">
          <UButton
            v-for="sig in detectedSignals"
            :key="sig.key"
            color="primary"
            variant="subtle"
            size="xs"
            class="h-auto py-1.5 px-2.5 gap-2 cursor-pointer"
            :title="$t('settings.devices.signalChipTooltip')"
            @click="applyDetectedSignal(sig)"
          >
            <span class="w-2 h-2 rounded-full bg-primary-500 shrink-0" />
            <span class="font-mono font-bold">TID: {{ sig.tidUpper }}</span>
            <span class="text-[11px] opacity-75 font-mono">({{ sig.username }}/{{ sig.deviceId }})</span>
            <UBadge
              v-if="sig.battery !== null"
              color="primary"
              variant="soft"
              size="xs"
            >
              🔋{{ sig.battery }}%
            </UBadge>
            <GTime
              v-if="sig.timestamp"
              :value="sig.timestamp"
              relative
              class="text-[10px] text-primary-600/80 dark:text-primary-400/80"
            />
            <span v-else class="text-[10px] text-primary-600/80 dark:text-primary-400/80">{{ sig.timeAgo }}</span>
            <UBadge color="primary" variant="solid" size="xs">
              {{ $t('settings.devices.oneClickFill') }}
            </UBadge>
          </UButton>
        </div>
      </GSettingRow>

      <!-- 기기 식별자 입력 필드 -->
      <div class="py-4 space-y-3 text-xs">
        <div class="grid grid-cols-1 lg:grid-cols-4 gap-3">
          <UFormField :label="$t('settings.devices.deviceNameLabel')" required>
            <UInput
              v-model="newDevice.device_name"
              size="sm"
              class="w-full"
              :placeholder="$t('settings.devices.deviceNamePlaceholder')"
            />
          </UFormField>

          <UFormField :label="$t('settings.devices.usernameLabel')" required>
            <UInput
              v-model="newDevice.owntracks_username"
              size="sm"
              class="w-full font-mono"
              :placeholder="$t('settings.devices.usernamePlaceholder')"
            />
          </UFormField>

          <UFormField :label="$t('settings.devices.deviceIdLabel')">
            <UInput
              v-model="newDevice.device_id"
              size="sm"
              class="w-full font-mono"
              :placeholder="$t('settings.devices.deviceIdPlaceholder')"
            />
          </UFormField>

          <UFormField
            :label="$t('settings.devices.tidLabel')"
            :hint="$t('settings.devices.tidExample')"
            :help="$t('settings.devices.tidCaseInsensitive')"
          >
            <div class="flex items-center gap-1.5">
              <UInput
                v-model="newDevice.tracker_id"
                size="sm"
                maxlength="2"
                class="flex-1 font-mono uppercase"
                :placeholder="$t('settings.devices.tidPlaceholder')"
              />
              <UButton
                size="sm"
                color="neutral"
                variant="soft"
                icon="i-lucide-activity"
                :loading="isCheckingSignal"
                class="shrink-0 whitespace-nowrap"
                :title="$t('settings.devices.checkSignalTooltip')"
                @click="handleCheckSignal"
              >
                {{ $t('settings.devices.checkSignalButton') }}
              </UButton>
            </div>
          </UFormField>
        </div>

        <UAlert
          v-if="signalCheckResult"
          :color="signalCheckResult.found ? 'primary' : 'warning'"
          variant="subtle"
          :icon="signalCheckResult.found ? 'i-lucide-check-circle-2' : 'i-lucide-alert-circle'"
          :description="signalCheckResult.message"
        />
      </div>

      <!-- 색상 선택 -->
      <GSettingRow :label="$t('settings.devices.colorLabel')" icon="i-lucide-palette">
        <ColorSwatchPicker
          v-model="newDevice.color"
          :items="deviceColorItems"
          :aria-label="$t('settings.devices.colorLabel')"
          variant="circle"
        />
      </GSettingRow>

      <template #footer>
        <UButton
          size="sm"
          color="primary"
          variant="solid"
          icon="i-lucide-check"
          :loading="isSavingDevice"
          @click="handleSaveDevice"
        >
          {{ $t('settings.devices.registerButton') }}
        </UButton>
      </template>
    </GSection>

    <!-- 2. 등록된 가족 기기 목록 -->
    <GSection
      variant="card"
      as="h3"
      :title="$t('settings.devices.registeredListTitle', { count: allFamilyDevices.length })"
      icon="i-lucide-smartphone"
      :actions="registeredListActions"
      :divided="allFamilyDevices.length > 0"
    >
      <UAlert
        v-if="allFamilyDevices.length === 0"
        color="neutral"
        variant="subtle"
        icon="i-lucide-smartphone"
        :description="$t('settings.devices.emptyList')"
      />

      <template v-else>
        <article
          v-for="dev in allFamilyDevices"
          :key="dev.id"
          class="py-3 flex items-center justify-between gap-3 text-xs"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div
              class="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 font-bold text-xs shadow-xs"
              :style="{ backgroundColor: dev.color || '#4f46e5' }"
            >
              {{ (dev.tracker_id || dev.owntracks_username || 'D').slice(0, 2).toUpperCase() }}
            </div>
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="font-bold text-xs text-highlighted truncate">{{ dev.device_name }}</span>
                <UBadge
                  color="neutral"
                  variant="outline"
                  size="xs"
                  class="font-mono"
                >
                  TID: {{ dev.tracker_id || $t('settings.devices.none') }}
                </UBadge>
                <UBadge
                  v-if="getDeviceSignal(dev)"
                  color="primary"
                  variant="subtle"
                  size="xs"
                  :title="$t('settings.devices.signalOnlineTooltip', { timeAgo: formatSignalTimeAgo(getDeviceSignal(dev)), timestamp: formatSignalTimestamp(getDeviceSignal(dev)), battery: getDeviceSignal(dev)?.battery ?? '?' })"
                >
                  <span class="w-1.5 h-1.5 rounded-full bg-primary-500 animate-pulse" />
                  <span>{{ $t('settings.devices.signalOnline', { timeAgo: formatSignalTimeAgo(getDeviceSignal(dev)) }) }}</span>
                </UBadge>
                <UBadge
                  v-else
                  color="neutral"
                  variant="soft"
                  size="xs"
                  :title="$t('settings.devices.signalWaitingTooltip')"
                >
                  <span class="w-1.5 h-1.5 rounded-full bg-muted" />
                  <span>{{ $t('settings.devices.signalWaiting') }}</span>
                </UBadge>
              </div>
              <div class="flex items-center gap-2 text-[11px] text-toned font-mono truncate">
                <span>user: <strong class="text-highlighted">{{ dev.owntracks_username || dev.user_name || $t('settings.devices.unspecified') }}</strong></span>
                <span class="text-dimmed">•</span>
                <span>device: <strong class="text-highlighted">{{ dev.device_id || 'me' }}</strong></span>
              </div>
            </div>
          </div>

          <UButton
            size="xs"
            color="error"
            variant="ghost"
            icon="i-lucide-trash-2"
            class="shrink-0"
            :title="$t('settings.devices.deleteDeviceTooltip')"
            @click="handleDeleteDevice(dev.id, dev.device_name)"
          />
        </article>
      </template>
    </GSection>

    <!-- 3. 스마트폰 OwnTracks 앱 설정 안내 가이드 -->
    <section>
      <UAccordion
        :items="guideAccordionItems"
        :ui="{
          trigger: 'text-xs font-bold text-gof-800 dark:text-gof-200 py-2 cursor-pointer',
          content: 'pb-1'
        }"
      >
        <template #guide>
          <UAlert color="neutral" variant="subtle">
            <template #description>
              <ul class="list-disc pl-4 space-y-1 text-[11px] text-toned leading-relaxed">
                <li><strong>{{ $t('settings.devices.guideModeLabel') }}</strong>: {{ $t('settings.devices.guideModeValue') }}</li>
                <li><strong>{{ $t('settings.devices.guideHostUrlLabel') }}</strong>: <code class="px-1.5 py-0.5 rounded bg-default font-mono text-primary-700 dark:text-primary-400 font-bold select-all">{{ (relayUrl || 'http://your-relay-server:8001').replace(/\/+$/, '') }}/api/owntracks?token=&lt;YOUR_AUTH_TOKEN&gt;</code></li>
                <li>
                  <strong>{{ $t('settings.devices.guideAuthLabel') }}</strong>:
                  <ul class="list-[circle] pl-4 mt-0.5 space-y-0.5">
                    <li><strong>{{ $t('settings.devices.guideUsernameLabel') }}</strong>: {{ $t('settings.devices.guideUsernameDesc') }} (<code class="font-mono font-bold text-primary-500">dad</code>, <code class="font-mono font-bold text-primary-500">mom</code>)</li>
                    <li><strong>{{ $t('settings.devices.guideDeviceIdLabel') }}</strong>: {{ $t('settings.devices.guideDeviceIdDesc') }} (<code class="font-mono font-bold text-primary-500">galaxy</code>, <code class="font-mono font-bold text-primary-500">iphone</code>)</li>
                    <li><strong>{{ $t('settings.devices.guideTidLabel') }}</strong>: {{ $t('settings.devices.guideTidDesc') }} (<code class="font-mono font-bold text-primary-500">FA</code>, <code class="font-mono font-bold text-primary-500">MO</code>)</li>
                  </ul>
                </li>
              </ul>
            </template>
          </UAlert>
        </template>
      </UAccordion>
    </section>
  </UContainer>
</template>

<script setup lang="ts">
import type { AccordionItem } from '@nuxt/ui'
import type { DeviceSignal, DeviceSignalsApiResponse, UserDevice } from '#shared/types/domain'

const props = defineProps<{
  activeOrgId: string | null
  relayUrl: string
  allFamilyDevices: UserDevice[]
}>()

const emit = defineEmits<{
  refreshDevices: []
  refreshOrg: []
}>()

const { t } = useI18n()
const f = useFormat()
const notify = useNotify()
const confirm = useConfirm()

const guideAccordionItems = computed<AccordionItem[]>(() => [
  {
    label: t('settings.devices.guideTitle'),
    icon: 'i-lucide-help-circle',
    slot: 'guide'
  }
])

const { data: signalsData, refresh: refreshSignals, status: signalsStatus } = useLazyFetch<DeviceSignalsApiResponse>('/api/user/devices/signals')

const detectedSignals = computed<DeviceSignal[]>(() => signalsData.value?.signals || [])
const isLoadingSignals = computed(() => signalsStatus.value === 'pending')

const headerActions = computed(() => [
  {
    label: t('settings.devices.refreshSignalsButton'),
    size: 'xs' as const,
    color: 'neutral' as const,
    variant: 'outline' as const,
    icon: 'i-lucide-refresh-cw',
    loading: isLoadingSignals.value,
    tooltip: t('settings.devices.refreshSignalsTooltip'),
    onClick: () => refreshSignals()
  }
])

const registeredListActions = computed(() => [
  {
    label: t('settings.devices.refreshButton'),
    size: 'xs' as const,
    color: 'neutral' as const,
    variant: 'ghost' as const,
    icon: 'i-lucide-refresh-cw',
    onClick: () => emit('refreshDevices')
  }
])

const newDevice = reactive({
  device_name: '',
  owntracks_username: '',
  device_id: '',
  tracker_id: '',
  color: '#4f46e5'
})

const isSavingDevice = ref(false)
const isCheckingSignal = ref(false)
const signalCheckResult = ref<{ found: boolean, message: string, signal?: DeviceSignal } | null>(null)

const colorPresets = [
  { id: 'indigo', hex: '#4f46e5' },
  { id: 'emerald', hex: '#10b981' },
  { id: 'rose', hex: '#f43f5e' },
  { id: 'amber', hex: '#f59e0b' },
  { id: 'sky', hex: '#0284c7' },
  { id: 'purple', hex: '#9333ea' }
]

const deviceColorItems = computed(() =>
  colorPresets.map(color => ({
    value: color.hex,
    color: color.hex,
    label: t(`settings.devices.colors.${color.id}`)
  }))
)

const formatSignalTimeAgo = (sig: DeviceSignal | null | undefined): string =>
  (sig?.timestamp ? f.relative(sig.timestamp) : '') || sig?.timeAgo || ''

const formatSignalTimestamp = (sig: DeviceSignal | null | undefined): string =>
  (sig?.timestamp ? f.dateTime(sig.timestamp) : '') || sig?.timestampKst || ''

const handleCheckSignal = async () => {
  const tid = (newDevice.tracker_id || '').trim()
  if (!tid) {
    notify.warning(t('settings.devices.tidRequiredTitle'), t('settings.devices.tidRequiredDesc'))
    return
  }
  isCheckingSignal.value = true
  signalCheckResult.value = null
  try {
    const res = await $fetch<DeviceSignalsApiResponse>(`/api/user/devices/signals?tid=${encodeURIComponent(tid)}`)
    if (res.queryMatch) {
      signalCheckResult.value = res.queryMatch
    } else {
      signalCheckResult.value = {
        found: false,
        message: t('settings.devices.signalNotFound', { tid: tid.toUpperCase() })
      }
    }
    await refreshSignals()
  } catch (err) {
    signalCheckResult.value = {
      found: false,
      message: t('settings.devices.signalCheckFailed', { error: toErrorMessage(err, t('settings.devices.unknownError')) })
    }
  } finally {
    isCheckingSignal.value = false
  }
}

const applyDetectedSignal = (sig: DeviceSignal) => {
  newDevice.tracker_id = sig.tidUpper || sig.tid || ''
  newDevice.owntracks_username = sig.username || ''
  newDevice.device_id = sig.deviceId || ''
  if (!newDevice.device_name) {
    newDevice.device_name = t('settings.devices.defaultSmartphoneName', {
      username: sig.username,
      deviceId: sig.deviceId
    })
  }
  signalCheckResult.value = {
    found: true,
    message: t('settings.devices.signalAppliedMessage', {
      timeAgo: formatSignalTimeAgo(sig),
      battery: sig.battery ?? '?'
    }),
    signal: sig
  }
}

const getDeviceSignal = (dev: UserDevice): DeviceSignal | null => {
  if (!detectedSignals.value || detectedSignals.value.length === 0) return null
  const devTid = (dev.tracker_id || '').toLowerCase()
  const devUser = (dev.owntracks_username || '').toLowerCase()
  const devDev = (dev.device_id || '').toLowerCase()

  return detectedSignals.value.find((s) => {
    if (devTid && s.tid && s.tid.toLowerCase() === devTid) return true
    if (devUser && devDev && s.username.toLowerCase() === devUser && s.deviceId.toLowerCase() === devDev) return true
    return false
  }) || null
}

const handleSaveDevice = async () => {
  if (!newDevice.owntracks_username && !newDevice.device_id && !newDevice.tracker_id) {
    notify.warning(t('settings.devices.deviceInfoRequiredTitle'), t('settings.devices.deviceInfoRequiredDesc'))
    return
  }

  const enteredTid = (newDevice.tracker_id || '').trim().toLowerCase()
  if (enteredTid && detectedSignals.value.length > 0) {
    const matched = detectedSignals.value.find(s => s.tid.toLowerCase() === enteredTid)
    if (!matched) {
      const activeTids = detectedSignals.value.map(s => s.tidUpper).filter(Boolean).join(', ')
      const proceed = await confirm({
        title: t('settings.devices.undetectedTidConfirmTitle'),
        description: t('settings.devices.undetectedTidConfirmMessage', {
          tid: newDevice.tracker_id.toUpperCase(),
          activeTidsNote: activeTids ? t('settings.devices.undetectedTidActiveNote', { tids: activeTids }) : ''
        }),
        confirmLabel: t('settings.devices.undetectedTidConfirmLabel')
      })
      if (!proceed) return
    }
  }

  isSavingDevice.value = true
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/user/devices', {
      method: 'POST',
      body: {
        device_name: newDevice.device_name || t('settings.devices.defaultDeviceName', { username: newDevice.owntracks_username }),
        owntracks_username: newDevice.owntracks_username,
        device_id: newDevice.device_id,
        tracker_id: newDevice.tracker_id,
        color: newDevice.color,
        organization_id: props.activeOrgId || null
      }
    })
    notify.success(t('settings.devices.registerSuccessTitle'), res.message)
    newDevice.device_name = ''
    newDevice.tracker_id = ''
    signalCheckResult.value = null
    emit('refreshDevices')
    emit('refreshOrg')
    await refreshSignals()
  } catch (err) {
    notify.fromError(err, t('settings.devices.registerFailedTitle'))
  } finally {
    isSavingDevice.value = false
  }
}

const handleDeleteDevice = async (id: string, name: string) => {
  const ok = await confirm({
    title: t('settings.devices.deleteConfirmTitle'),
    description: t('settings.devices.deleteConfirmMessage', { name }),
    confirmLabel: t('settings.devices.deleteConfirmLabel'),
    destructive: true
  })
  if (!ok) return
  try {
    const res = await $fetch<{ success: boolean, message: string }>(`/api/user/devices/${id}`, {
      method: 'DELETE'
    })
    notify.success(t('settings.devices.deleteSuccessTitle'), res.message)
    emit('refreshDevices')
    emit('refreshOrg')
  } catch (err) {
    notify.fromError(err, t('settings.devices.deleteFailedTitle'))
  }
}
</script>
