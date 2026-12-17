<template>
  <!-- 조회 전용 모드 (조직 관리 화면: 등록된 기기 정보 조회만 표시) -->
  <GBlockSection
    v-if="readonly"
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
      :description="$t('settings.devices.emptyListReadonly')"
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
                <span class="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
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
      </article>
    </template>
  </GBlockSection>

  <!-- 관리 모드 (기기 등록 화면: 원클릭 간편 등록 + QR/.otrc 발급 + 목록 + 고급 수동 등록) -->
  <GBlockSection
    v-else
    :title="$t('settings.devices.registerTitle')"
    :tooltip="$t('settings.devices.quick.tooltip')"
    icon="i-lucide-smartphone"
    variant="plain"
    :actions="headerActions"
    :ui="{ title: 'text-xl', header: 'pb-3 border-b border-default', body: 'gap-6' }"
  >
    <!-- 1. 간편 기기 등록 (2단계: 기기 이름만 입력 → 식별자 자동 채번 + QR/.otrc 즉시 발급) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.devices.quick.title')"
      :tooltip="$t('settings.devices.quick.tooltip')"
      icon="i-lucide-sparkles"
    >
      <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
        <UInput
          v-model="quickDeviceName"
          size="sm"
          icon="i-lucide-smartphone"
          class="flex-1"
          :placeholder="$t('settings.devices.quick.deviceNamePlaceholder')"
          @keyup.enter="handleQuickRegister"
        />
        <UButton
          size="sm"
          color="primary"
          variant="solid"
          icon="i-lucide-qr-code"
          :loading="isQuickRegistering"
          class="shrink-0"
          @click="handleQuickRegister"
        >
          {{ $t('settings.devices.quick.registerButton') }}
        </UButton>
      </div>
    </GBlockSection>

    <!-- 2. OwnTracks 앱 연결 패널 (방금 등록한 기기 또는 목록에서 QR/.otrc 선택 시) -->
    <GBlockSection
      v-if="activeSetupDevice"
      variant="card"
      as="h3"
      :title="$t('settings.devices.quick.setupPanelTitle', { name: activeSetupDevice.device_name })"
      icon="i-lucide-qr-code"
      :actions="setupPanelActions"
    >
      <div class="space-y-4 text-xs">
        <!-- 자동 배정된 식별자 요약 -->
        <div class="flex flex-wrap items-center gap-2">
          <UBadge
            color="primary"
            variant="subtle"
            size="sm"
            class="font-mono"
          >
            TID: {{ activeSetupDevice.tracker_id || 'GL' }}
          </UBadge>
          <UBadge
            color="neutral"
            variant="outline"
            size="sm"
            class="font-mono"
          >
            user: {{ activeSetupDevice.owntracks_username || 'user' }}
          </UBadge>
          <UBadge
            color="neutral"
            variant="outline"
            size="sm"
            class="font-mono"
          >
            device: {{ activeSetupDevice.device_id || 'phone' }}
          </UBadge>
        </div>

        <!-- 1단계 + 2단계 안내 & QR / .otrc -->
        <div class="grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-5 items-start">
          <!-- 좌측: 로컬 생성 QR 코드 -->
          <div class="flex flex-col items-center gap-2">
            <div class="bg-white p-3 rounded-xl border border-default shadow-xs flex items-center justify-center min-w-[184px] min-h-[184px]">
              <NuxtImg
                v-if="qrDataUrl"
                provider="none"
                :src="qrDataUrl"
                :alt="$t('settings.devices.quick.qrAlt')"
                class="size-40"
              />
              <GLoading
                v-else
                variant="inline"
                size="sm"
                label=""
              />
            </div>
            <p class="text-[10px] text-muted text-center max-w-[192px]">
              {{ $t('settings.devices.quick.qrPrivacyNote') }}
            </p>
          </div>

          <!-- 우측: 2단계 가이드 + 버튼 + 실시간 연결 상태 -->
          <div class="space-y-4 min-w-0">
            <div class="space-y-1.5">
              <p class="font-bold text-highlighted">
                {{ $t('settings.devices.quick.step1Title') }}
              </p>
              <p class="text-muted">
                {{ $t('settings.devices.quick.step1Desc') }}
              </p>
              <div class="flex flex-wrap items-center gap-2 pt-0.5">
                <UButton
                  to="https://play.google.com/store/apps/details?id=org.owntracks.android"
                  target="_blank"
                  external
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-smartphone"
                >
                  Android (Google Play)
                </UButton>
                <UButton
                  to="https://apps.apple.com/app/owntracks/id692424691"
                  target="_blank"
                  external
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-smartphone"
                >
                  iOS (App Store)
                </UButton>
              </div>
            </div>

            <USeparator />

            <div class="space-y-2">
              <p class="font-bold text-highlighted">
                {{ $t('settings.devices.quick.step2Title') }}
              </p>
              <p class="text-muted">
                {{ $t('settings.devices.quick.step2Desc') }}
              </p>

              <!-- 주요 장소(.otrc / QR waypoints) 포함 옵션 -->
              <div class="rounded-lg border border-default bg-muted/40 px-3 py-2 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <UCheckbox
                    v-model="includeWaypoints"
                    :disabled="exportPlaces.length === 0"
                    :label="$t('settings.devices.quick.includeWaypointsLabel', { count: Math.min(exportPlaces.length, MAX_OWNTRACKS_WAYPOINTS) })"
                    size="sm"
                  />
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="link"
                    icon="i-lucide-map-pin"
                    @click="emit('managePlaces')"
                  >
                    {{ $t('settings.devices.quick.managePlacesButton') }}
                  </UButton>
                </div>
                <div
                  v-if="includeWaypoints && includedPlaceSummary.length > 0"
                  class="flex flex-wrap items-center gap-1"
                >
                  <UBadge
                    v-for="place in includedPlaceSummary"
                    :key="place.id"
                    :color="place.scope === 'org' ? 'info' : 'primary'"
                    variant="soft"
                    size="xs"
                  >
                    {{ place.title }} ({{ place.radius || 30 }}m)
                  </UBadge>
                </div>
                <p
                  v-if="includeWaypoints && qrWaypointsFallback"
                  class="text-[10px] text-warning-600 dark:text-warning-400"
                >
                  {{ $t('settings.devices.quick.qrWaypointsSkippedHint', { max: qrIncludedWaypointCount }) }}
                </p>
              </div>

              <div class="flex flex-wrap items-center gap-2 pt-0.5">
                <UButton
                  :to="activeSetupDeepLink"
                  external
                  size="sm"
                  color="primary"
                  variant="solid"
                  icon="i-lucide-external-link"
                >
                  {{ $t('settings.devices.quick.openInAppButton') }}
                </UButton>
                <UButton
                  size="sm"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-download"
                  @click="downloadOtrcFile(activeSetupDevice)"
                >
                  {{ $t('settings.devices.quick.downloadOtrcButton') }}
                </UButton>
              </div>
            </div>

            <!-- 실시간 연결 상태 자동 감지 -->
            <UAlert
              v-if="activeSetupSignal"
              color="primary"
              variant="subtle"
              icon="i-lucide-check-circle-2"
              :description="$t('settings.devices.quick.connectedSuccess', { timeAgo: formatSignalTimeAgo(activeSetupSignal) })"
            />
            <div
              v-else
              class="rounded-lg border border-default bg-muted/50 px-3 py-2.5 flex items-center justify-between gap-2"
            >
              <GLoading
                variant="inline"
                size="sm"
                :label="$t('settings.devices.quick.waitingConnection')"
              />
              <UButton
                size="xs"
                color="neutral"
                variant="ghost"
                icon="i-lucide-refresh-cw"
                :loading="isLoadingSignals"
                @click="refreshSignals()"
              />
            </div>
          </div>
        </div>
      </div>
    </GBlockSection>

    <!-- 3. 등록된 가족 기기 목록 -->
    <GBlockSection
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
                  <span class="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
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

          <div class="flex items-center gap-1.5 shrink-0">
            <UButton
              v-if="canOpenSetup(dev)"
              size="xs"
              color="primary"
              variant="subtle"
              icon="i-lucide-qr-code"
              :title="$t('settings.devices.quick.openSetupTooltip')"
              @click="openSetupPanel(dev)"
            >
              {{ $t('settings.devices.quick.openSetupButton') }}
            </UButton>
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              :title="$t('settings.devices.deleteDeviceTooltip')"
              @click="handleDeleteDevice(dev.id, dev.device_name)"
            />
          </div>
        </article>
      </template>
    </GBlockSection>

    <!-- 4. 고급(수동 등록 · 실시간 신호 선택) 및 OwnTracks 수동 설정 가이드 (아코디언) -->
    <section>
      <UAccordion
        :items="extraAccordionItems"
        :ui="{
          trigger: 'text-xs font-bold text-gof-800 dark:text-gof-200 py-2 cursor-pointer',
          content: 'pb-2'
        }"
      >
        <template #advanced>
          <GBlockSection variant="card" divided class="mt-1">
            <!-- 중계 서버 실시간 수신 신호 칩 -->
            <GBlockSettingRow
              icon="i-lucide-radio"
              :tooltip="$t('settings.devices.detectedSignalsHint')"
              :ui="{ icon: 'text-primary animate-pulse' }"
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
                  <span class="w-2 h-2 rounded-full bg-primary shrink-0" />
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
            </GBlockSettingRow>

            <!-- 수동 기기 식별자 입력 필드 -->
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
          </GBlockSection>
        </template>

        <template #guide>
          <UAlert color="neutral" variant="subtle" class="mt-1">
            <template #description>
              <ul class="list-disc pl-4 space-y-1.5 text-[11px] text-toned leading-relaxed">
                <li><strong>{{ $t('settings.devices.guideModeLabel') }}</strong>: {{ $t('settings.devices.guideModeValue') }}</li>
                <li>
                  <strong>{{ $t('settings.devices.guideHostUrlLabel') }}</strong>:
                  <span class="inline-flex flex-wrap items-center gap-1.5 align-middle">
                    <code class="px-1.5 py-0.5 rounded bg-default font-mono text-primary-strong font-bold select-all break-all">{{ owntracksDirectUrl }}</code>
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="subtle"
                      icon="i-lucide-copy"
                      @click="copyOwntracksUrl"
                    >
                      {{ $t('settings.relay.copy') }}
                    </UButton>
                  </span>
                  <p v-if="!hasIngestTokenInGuide" class="mt-1 text-warning">
                    {{ $t('settings.devices.token.guideNoTokenHint') }}
                  </p>
                </li>
                <li>
                  <strong>{{ $t('settings.devices.guideAuthLabel') }}</strong>:
                  <ul class="list-[circle] pl-4 mt-0.5 space-y-0.5">
                    <li><strong>{{ $t('settings.devices.guideUsernameLabel') }}</strong>: {{ $t('settings.devices.guideUsernameDesc') }} (<code class="font-mono font-bold text-primary">dad</code>, <code class="font-mono font-bold text-primary">mom</code>)</li>
                    <li><strong>{{ $t('settings.devices.guideDeviceIdLabel') }}</strong>: {{ $t('settings.devices.guideDeviceIdDesc') }} (<code class="font-mono font-bold text-primary">galaxy</code>, <code class="font-mono font-bold text-primary">iphone</code>)</li>
                    <li><strong>{{ $t('settings.devices.guideTidLabel') }}</strong>: {{ $t('settings.devices.guideTidDesc') }} (<code class="font-mono font-bold text-primary">FA</code>, <code class="font-mono font-bold text-primary">MO</code>)</li>
                  </ul>
                </li>
              </ul>
            </template>
          </UAlert>
        </template>
      </UAccordion>
    </section>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { AccordionItem } from '@nuxt/ui'
import type {
  DeviceSignal,
  DeviceSignalsApiResponse,
  UserDevice
} from '#shared/types/domain'
import {
  generateAutoDeviceCredentials,
  MAX_OWNTRACKS_WAYPOINTS
} from '#shared/utils/owntracksConfig'

const props = withDefaults(defineProps<{
  activeOrgId: string | null
  relayUrl: string
  owntracksIngestToken?: string
  defaultDeviceColor?: string
  currentUser?: { id?: string, name?: string | null, email?: string | null } | null
  myDevices?: UserDevice[]
  allFamilyDevices: UserDevice[]
  autoOpenQrTrigger?: number
  /** 활성 조직 owner/admin — 구성원 기기의 QR(수신 토큰)도 열 수 있음 */
  canManageOrgDevices?: boolean
  readonly?: boolean
}>(), {
  owntracksIngestToken: '',
  defaultDeviceColor: '',
  currentUser: null,
  myDevices: () => [],
  autoOpenQrTrigger: 0,
  canManageOrgDevices: false,
  readonly: false
})

// 기기 QR(수신 토큰): 본인 기기 또는 같은 조직 관리자만 (서버 /devices/:id/token 과 같은 규칙)
const canOpenSetup = (dev: UserDevice) =>
  dev.user_id === props.currentUser?.id
  || (props.canManageOrgDevices && Boolean(dev.organization_id) && dev.organization_id === props.activeOrgId)

const emit = defineEmits<{
  refreshDevices: []
  refreshOrg: []
  manageDevices: []
  managePlaces: []
}>()

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()

const {
  refreshSignals,
  refreshExportPlaces,
  exportPlaces,
  includedPlaceSummary,
  includeWaypoints,
  isRefreshingQrPlaces,
  qrIncludedWaypointCount,
  qrWaypointsFallback,
  detectedSignals,
  isLoadingSignals,
  activeSetupDevice,
  isIssuingToken,
  qrDataUrl,
  formatSignalTimeAgo,
  formatSignalTimestamp,
  owntracksDirectUrl,
  hasIngestTokenInGuide,
  copyOwntracksUrl,
  activeSetupDeepLink,
  getDeviceSignal,
  activeSetupSignal,
  reapplyPlacesToActiveQr,
  openSetupPanel,
  regenerateActiveDeviceToken,
  closeSetupPanel,
  downloadOtrcFile
} = useDeviceSetup({
  sharedToken: () => props.owntracksIngestToken || '',
  myDevices: () => props.myDevices || [],
  autoOpenQrTrigger: () => props.autoOpenQrTrigger || 0,
  onDevicesChanged: () => emit('refreshDevices')
})

const extraAccordionItems = computed<AccordionItem[]>(() => [
  {
    label: t('settings.devices.quick.advancedAccordionTitle'),
    icon: 'i-lucide-sliders-horizontal',
    slot: 'advanced'
  },
  {
    label: t('settings.devices.guideTitle'),
    icon: 'i-lucide-help-circle',
    slot: 'guide'
  }
])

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

const registeredListActions = computed(() => {
  const actions: Array<{
    label: string
    size: 'xs'
    color: 'neutral' | 'primary'
    variant: 'ghost' | 'outline'
    icon: string
    onClick: () => void
  }> = [
    {
      label: t('settings.devices.refreshButton'),
      size: 'xs',
      color: 'neutral',
      variant: 'ghost',
      icon: 'i-lucide-refresh-cw',
      onClick: () => emit('refreshDevices')
    }
  ]

  if (props.readonly) {
    actions.push({
      label: t('settings.devices.manageInRelayButton'),
      size: 'xs',
      color: 'primary',
      variant: 'outline',
      icon: 'i-lucide-smartphone',
      onClick: () => emit('manageDevices')
    })
  }

  return actions
})

const setupPanelActions = computed(() => [
  {
    label: t('settings.devices.quick.reapplyQrButton'),
    size: 'xs' as const,
    color: 'primary' as const,
    variant: 'soft' as const,
    icon: 'i-lucide-refresh-cw',
    loading: isRefreshingQrPlaces.value,
    tooltip: t('settings.devices.quick.reapplyQrTooltip'),
    onClick: () => reapplyPlacesToActiveQr(true)
  },
  {
    label: t('settings.devices.token.regenerateButton'),
    size: 'xs' as const,
    color: 'warning' as const,
    variant: 'ghost' as const,
    icon: 'i-lucide-key-round',
    loading: isIssuingToken.value,
    tooltip: t('settings.devices.token.regenerateTooltip'),
    onClick: () => regenerateActiveDeviceToken()
  },
  {
    label: t('settings.devices.quick.closeSetupButton'),
    size: 'xs' as const,
    color: 'neutral' as const,
    variant: 'ghost' as const,
    icon: 'i-lucide-x',
    onClick: () => closeSetupPanel()
  }
])

// 간편 등록 상태 및 QR/.otrc 패널
const quickDeviceName = ref('')
const isQuickRegistering = ref(false)

// 수동 등록 폼 상태
const newDevice = reactive({
  device_name: '',
  owntracks_username: '',
  device_id: '',
  tracker_id: ''
})

const isSavingDevice = ref(false)
const isCheckingSignal = ref(false)
const signalCheckResult = ref<{ found: boolean, message: string, signal?: DeviceSignal } | null>(null)

const handleQuickRegister = async () => {
  const creds = generateAutoDeviceCredentials(props.currentUser, props.allFamilyDevices)
  const userName = (props.currentUser?.name || '').trim()
  const fallbackName = userName
    ? t('settings.devices.quick.defaultDeviceName', { name: userName })
    : t('settings.devices.quick.defaultFallbackName')
  const deviceName = quickDeviceName.value.trim() || fallbackName

  isQuickRegistering.value = true
  try {
    const res = await $fetch<{ success: boolean, message: string, device?: { id: string } }>('/api/user/devices', {
      method: 'POST',
      body: {
        device_name: deviceName,
        owntracks_username: creds.owntracks_username,
        device_id: creds.device_id,
        tracker_id: creds.tracker_id,
        color: props.defaultDeviceColor || undefined,
        organization_id: props.activeOrgId || null
      }
    })
    notify.success(t('settings.devices.registerSuccessTitle'), res.message)
    quickDeviceName.value = ''
    emit('refreshDevices')
    emit('refreshOrg')
    if (res.device?.id) {
      await openSetupPanel({
        id: res.device.id,
        device_name: deviceName,
        owntracks_username: creds.owntracks_username,
        device_id: creds.device_id,
        tracker_id: creds.tracker_id
      })
    }
  } catch (err) {
    notify.fromError(err, t('settings.devices.registerFailedTitle'))
  } finally {
    isQuickRegistering.value = false
  }
}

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
        color: props.defaultDeviceColor || undefined,
        organization_id: props.activeOrgId || null
      }
    })
    notify.success(t('settings.devices.registerSuccessTitle'), res.message)
    newDevice.device_name = ''
    newDevice.tracker_id = ''
    signalCheckResult.value = null
    emit('refreshDevices')
    emit('refreshOrg')
    await Promise.all([refreshSignals(), refreshExportPlaces()])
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
