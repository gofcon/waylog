<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.integrations.title')"
      :tooltip="$t('settings.integrations.description')"
      icon="i-lucide-plug"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <UButton
          color="primary"
          size="sm"
          icon="i-lucide-check"
          :loading="isSaving"
          @click="emit('save')"
        >
          {{ $t('settings.integrations.save') }}
        </UButton>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <!-- 0-A. 외부 지도 장소 가져오기 (네이버 MY플레이스 / 구글 지도 / 파일) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.places.title')"
      :tooltip="$t('settings.integrations.places.description')"
      icon="i-lucide-map-pin-plus"
      icon-class="text-primary-600 dark:text-primary-400"
      :ui="{ body: 'space-y-3 text-xs' }"
    >
      <template #actions>
        <input
          ref="placeFileInputRef"
          type="file"
          accept=".json,.csv,.geojson"
          class="hidden"
          @change="handlePlaceFileUpload"
        >
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-file-up"
          :loading="isImportingPlaceFile"
          :title="$t('settings.integrations.places.fileButtonTitle')"
          @click="triggerPlaceFileInput"
        >
          {{ $t('settings.integrations.places.fileButton') }}
        </UButton>
      </template>

      <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
        <UInput
          v-model="importPlaceUrlInput"
          icon="i-lucide-link-2"
          size="sm"
          class="flex-1"
          :placeholder="$t('settings.integrations.places.urlPlaceholder')"
          @paste="handleImportPlaceUrlPaste"
          @keyup.enter="importPlacesFromUrl"
        />
        <UButton
          size="sm"
          color="primary"
          icon="i-lucide-download-cloud"
          :loading="isImportingPlaceUrl"
          :disabled="!importPlaceUrlInput.trim()"
          @click="importPlacesFromUrl"
        >
          {{ $t('settings.integrations.places.importButton') }}
        </UButton>
      </div>

      <UAlert
        v-if="placeImportMsg"
        color="primary"
        variant="subtle"
        icon="i-lucide-check-circle"
        :description="placeImportMsg"
      />

      <UAlert
        color="neutral"
        variant="soft"
        icon="i-lucide-info"
        :ui="{ root: 'p-2.5', description: 'text-[11px] text-muted' }"
      >
        <template #description>
          <i18n-t keypath="settings.integrations.places.tip" tag="span">
            <template #tipLabel>
              <strong>{{ $t('settings.integrations.places.tipLabel') }}</strong>
            </template>
            <template #myPlacePath>
              <strong>{{ $t('settings.integrations.places.tipMyPlacePath') }}</strong>
            </template>
            <template #sharePath>
              <strong>{{ $t('settings.integrations.places.tipSharePath') }}</strong>
            </template>
            <template #geocodingLink>
              <NuxtLink to="/settings?tab=geocoding" class="font-bold text-primary-700 dark:text-primary-400 hover:underline">
                {{ $t('settings.integrations.places.tipGeocodingLink') }}
              </NuxtLink>
            </template>
          </i18n-t>
        </template>
      </UAlert>
    </GBlockSection>

    <!-- 0. 로컬 / Google Drive 사진 폴더 자동 연동 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.photos.title')"
      :tooltip="$t('settings.integrations.photos.description')"
      icon="i-lucide-folder-search"
      icon-class="text-primary-500"
      :ui="{ body: 'space-y-3 text-xs' }"
    >
      <template #actions>
        <UButton
          size="xs"
          color="primary"
          variant="soft"
          icon="i-lucide-scan-search"
          :loading="isScanningPhotoFolder"
          :disabled="!settings.photo_library_paths.trim()"
          @click="runPhotoFolderScan"
        >
          {{ $t('settings.integrations.photos.scanButton') }}
        </UButton>
      </template>

      <UFormField :label="$t('settings.integrations.photos.pathsLabel')" size="xs">
        <UTextarea
          v-model="settings.photo_library_paths"
          :rows="3"
          :placeholder="$t('settings.integrations.photos.pathsPlaceholder')"
          size="sm"
          class="w-full font-mono"
        />
        <template #help>
          <i18n-t keypath="settings.integrations.photos.hint" tag="span" class="text-[11px] text-muted">
            <template #highlight>
              <strong>{{ $t('settings.integrations.photos.hintHighlight') }}</strong>
            </template>
          </i18n-t>
        </template>
      </UFormField>

      <UAlert
        v-if="photoScanMsg"
        color="primary"
        variant="subtle"
        icon="i-lucide-check-circle"
        :title="photoScanMsg"
      >
        <template v-if="photoScanMissingRoots.length > 0" #description>
          <span class="text-[11px] text-warning-700 dark:text-warning-300">
            {{ $t('settings.integrations.photos.missingRoots', { paths: photoScanMissingRoots.join(', ') }) }}
          </span>
        </template>
      </UAlert>
    </GBlockSection>

    <!-- 1. Google Chrome 방문 기록 설정 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.chrome.title')"
      :tooltip="$t('settings.integrations.chrome.description')"
      icon="i-lucide-globe"
      icon-class="text-gof-600 dark:text-gof-300"
      :ui="settings.chrome_enabled ? { body: 'space-y-3 text-xs' } : { header: 'border-b-0', body: 'hidden' }"
    >
      <template #actions>
        <USwitch v-model="settings.chrome_enabled" color="primary" />
      </template>

      <GBlockSettingRow
        v-if="settings.chrome_enabled"
        stacked
        :label="$t('settings.integrations.chrome.pathLabel')"
        :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <template #description>
          <i18n-t keypath="settings.integrations.chrome.hint" tag="span">
            <template #path>
              <strong>{{ $t('settings.integrations.chrome.hintPath') }}</strong>
            </template>
          </i18n-t>
        </template>

        <div class="w-full flex flex-wrap items-center gap-2">
          <UInput
            v-model="settings.chrome_path"
            :placeholder="$t('settings.integrations.chrome.pathPlaceholder')"
            size="sm"
            class="flex-1 min-w-[220px] font-mono"
          />
          <UButton
            to="/activity/browse"
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-arrow-right"
          >
            {{ $t('settings.integrations.syncFromActivity') }}
          </UButton>
        </div>
      </GBlockSettingRow>
    </GBlockSection>

    <!-- 3. 카드 결제 / Pay 푸시 연동 (Android · iOS · OCI 중계기) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.expense.title')"
      :tooltip="$t('settings.integrations.expense.description')"
      icon="i-lucide-credit-card"
      icon-class="text-warning-500"
      :ui="{ body: 'space-y-4 text-xs' }"
    >
      <template #actions>
        <UButton
          to="/activity/messages"
          size="xs"
          color="primary"
          variant="soft"
          icon="i-lucide-arrow-right"
          :title="$t('settings.integrations.expense.syncButtonTitle')"
        >
          {{ $t('settings.integrations.syncFromActivity') }}
        </UButton>
      </template>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <UFormField :label="$t('settings.integrations.expense.webhookUrlLabel')" size="xs">
          <div class="flex items-center gap-1.5">
            <UInput
              :model-value="webhookEndpointUrl"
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
              @click="copyWebhookUrl"
            >
              {{ $t('settings.integrations.copy') }}
            </UButton>
          </div>
        </UFormField>

        <UFormField :label="$t('settings.integrations.expense.webhookTokenLabel')" size="xs">
          <UInput
            v-model="settings.expense_webhook_token"
            size="sm"
            class="w-full font-mono"
            :ui="{ base: 'text-[11px]' }"
          />
        </UFormField>
      </div>

      <USeparator />

      <!-- Pay 푸시 원문 파싱 테스트 & 즉시 등록 -->
      <section class="space-y-2.5">
        <GBlockSectionHeader
          as="h4"
          :title="$t('settings.integrations.expense.testTitle')"
          icon="i-lucide-sparkles"
          icon-class="text-warning-500"
          :ui="{ title: 'text-xs font-semibold text-default', actions: 'gap-1' }"
        >
          <template #actions>
            <UButton
              v-for="sample in pushSamples"
              :key="sample.label"
              size="xs"
              color="neutral"
              variant="outline"
              @click="applyPushSample(sample)"
            >
              {{ $t('settings.integrations.expense.sampleButton', { label: sample.label }) }}
            </UButton>
          </template>
        </GBlockSectionHeader>

        <UTextarea
          v-model="testPushRawText"
          :rows="2"
          :placeholder="$t('settings.integrations.expense.testPlaceholder')"
          size="sm"
          class="w-full"
        />

        <div class="flex items-center gap-2">
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-scan-search"
            :loading="isTestingPush"
            :disabled="!testPushRawText.trim()"
            @click="runPushTest('preview')"
          >
            {{ $t('settings.integrations.expense.previewButton') }}
          </UButton>
          <UButton
            size="xs"
            color="primary"
            icon="i-lucide-plus-circle"
            :loading="isTestingPush"
            :disabled="!testPushRawText.trim()"
            @click="runPushTest('save')"
          >
            {{ $t('settings.integrations.expense.saveToTimelineButton') }}
          </UButton>
        </div>

        <dl
          v-if="parsedPushPreview"
          class="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2.5 border-t border-default text-[11px]"
        >
          <div>
            <dt class="text-muted">
              {{ $t('settings.integrations.expense.preview.merchant') }}
            </dt>
            <dd class="font-bold text-highlighted">
              {{ parsedPushPreview.title }}
            </dd>
          </div>
          <div>
            <dt class="text-muted">
              {{ $t('settings.integrations.expense.preview.amount') }}
            </dt>
            <dd class="font-bold text-warning-700 dark:text-warning-300">
              {{ $t('settings.integrations.expense.preview.amountUnit', { amount: f.number(parsedPushPreview.amount) }) }}
            </dd>
          </div>
          <div>
            <dt class="text-muted">
              {{ $t('settings.integrations.expense.preview.methodCategory') }}
            </dt>
            <dd class="font-bold text-default">
              {{ parsedPushPreview.payMethod }} ({{ parsedPushPreview.category }})
            </dd>
          </div>
          <div>
            <dt class="text-muted">
              {{ $t('settings.integrations.expense.preview.timestamp') }}
            </dt>
            <dd class="font-mono font-bold text-default">
              <GTime :value="parsedPushPreview.timestamp" format="dateTime" />
            </dd>
          </div>
        </dl>
      </section>

      <USeparator />

      <!-- 기기별 연동 가이드 탭 (Android / iOS / OCI 중계기) -->
      <section class="space-y-3">
        <GBlockSectionHeader
          as="h4"
          :title="$t('settings.integrations.expense.guide.title')"
          :ui="{ title: 'text-xs font-semibold text-default' }"
        >
          <template #actions>
            <UTabs
              v-model="activeGuideTab"
              :items="guideTabs"
              :content="false"
              size="xs"
            />
          </template>
        </GBlockSectionHeader>

        <article v-if="activeGuideTab === 'android'" class="space-y-2 text-[11px] text-toned">
          <i18n-t keypath="settings.integrations.expense.guide.androidDesc" tag="p">
            <template #app>
              <strong>MacroDroid</strong>
            </template>
            <template #trigger>
              <strong>{{ $t('settings.integrations.expense.guide.androidTrigger') }}</strong>
            </template>
            <template #action>
              <strong>{{ $t('settings.integrations.expense.guide.androidAction') }}</strong>
            </template>
            <template #relayUrl>
              <code>{RELAY_URL}/api/expense</code>
            </template>
          </i18n-t>
          <pre class="bg-elevated border border-default text-default p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{
  "appName": "{not_app_name}",
  "notificationTitle": "{not_title}",
  "notificationBody": "{notification}",
  "deviceId": "{{ $t('settings.integrations.expense.guide.deviceIdPlaceholder') }}"
}</code></pre>
        </article>

        <article v-else-if="activeGuideTab === 'ios'" class="space-y-2 text-[11px] text-toned">
          <i18n-t keypath="settings.integrations.expense.guide.iosDesc" tag="p">
            <template #trigger>
              <strong>{{ $t('settings.integrations.expense.guide.iosTrigger') }}</strong>
            </template>
            <template #action>
              <strong>{{ $t('settings.integrations.expense.guide.iosAction') }}</strong>
            </template>
          </i18n-t>
          <pre class="bg-elevated border border-default text-default p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{
  "merchant": "{{ $t('settings.integrations.expense.guide.iosMerchant') }}",
  "amount": "{{ $t('settings.integrations.expense.guide.iosAmount') }}",
  "payMethod": "{{ $t('settings.integrations.expense.guide.iosPayMethod') }}",
  "deviceId": "{{ $t('settings.integrations.expense.guide.deviceIdPlaceholder') }}"
}</code></pre>
        </article>

        <article v-else class="space-y-2 text-[11px] text-toned">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <i18n-t keypath="settings.integrations.expense.guide.ociDesc" tag="p">
              <template #postRoute>
                <code>POST /api/expense</code>
              </template>
              <template #getRoute>
                <code>GET /api/expenses</code>
              </template>
            </i18n-t>
            <UButton
              size="xs"
              color="neutral"
              variant="subtle"
              icon="i-lucide-copy"
              @click="copyOciSnippet"
            >
              {{ $t('settings.integrations.expense.guide.copyCode') }}
            </UButton>
          </div>
          <pre class="bg-elevated border border-default text-default p-2.5 rounded-xl text-[10px] overflow-x-auto font-mono max-h-56"><code>{{ ociExpenseRelaySnippet }}</code></pre>
        </article>
      </section>
    </GBlockSection>

    <!-- 4. Meta WhatsApp Cloud API 연동 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.whatsapp.title')"
      :tooltip="$t('settings.integrations.whatsapp.description')"
      icon="i-lucide-message-circle"
      icon-class="text-primary-600 dark:text-primary-400"
      :ui="{ body: 'space-y-3 text-xs' }"
    >
      <template #actions>
        <UBadge
          v-if="envStatus?.whatsapp_verify_token || settings.whatsapp_verify_token"
          color="primary"
          variant="subtle"
          size="sm"
        >
          {{ $t('settings.integrations.whatsapp.configuredBadge') }}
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
  </UContainer>
</template>

<script setup lang="ts">
import type { EnvStatusState, SecretStatusState, SettingsFormState } from '#shared/types/domain'

const settings = defineModel<SettingsFormState>('settings', { required: true })

defineProps<{
  secretStatus?: SecretStatusState
  envStatus?: EnvStatusState
  isSaving?: boolean
}>()

const emit = defineEmits<{
  save: []
}>()

const { t } = useI18n()
const notify = useNotify()
const f = useFormat()

const importPlaceUrlInput = ref('')
const isImportingPlaceUrl = ref(false)
const isImportingPlaceFile = ref(false)
const placeFileInputRef = ref<HTMLInputElement | null>(null)
const placeImportMsg = ref('')

const triggerPlaceFileInput = () => {
  placeFileInputRef.value?.click()
}

const handleImportPlaceUrlPaste = (event: ClipboardEvent) => {
  const pasted = event.clipboardData?.getData('text') || ''
  if (!pasted) return
  const match = pasted.match(/https?:\/\/[^\s<>"'\]})]+/i)
  if (match && pasted.trim() !== match[0]) {
    event.preventDefault()
    importPlaceUrlInput.value = match[0].replace(/[.,;:!?)\]]+$/, '')
  }
}

const handlePlaceFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  isImportingPlaceFile.value = true
  placeImportMsg.value = ''
  try {
    const text = await file.text()
    const res = await $fetch<{
      success: boolean
      message: string
      folderName: string
    }>('/api/settings/import-places', {
      method: 'POST',
      body: {
        fileContent: text,
        fileName: file.name
      }
    })
    placeImportMsg.value = `[${res.folderName}] ${res.message}`
    notify.success(t('settings.integrations.toast.placeImportCompleteTitle', { folderName: res.folderName }), res.message)
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.fileImportFailedTitle'))
  } finally {
    isImportingPlaceFile.value = false
    if (target) target.value = ''
  }
}

const importPlacesFromUrl = async () => {
  const url = importPlaceUrlInput.value.trim()
  if (!url) {
    notify.warning(t('settings.integrations.toast.urlRequiredTitle'), t('settings.integrations.toast.urlRequiredDesc'))
    return
  }

  isImportingPlaceUrl.value = true
  placeImportMsg.value = ''
  try {
    const res = await $fetch<{
      success: boolean
      message: string
      folderName: string
    }>('/api/settings/import-places', {
      method: 'POST',
      body: { url }
    })
    placeImportMsg.value = `[${res.folderName}] ${res.message}`
    notify.success(t('settings.integrations.toast.placeImportCompleteTitle', { folderName: res.folderName }), res.message)
    importPlaceUrlInput.value = ''
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.placeImportFailedTitle'))
  } finally {
    isImportingPlaceUrl.value = false
  }
}

const isScanningPhotoFolder = ref(false)
const photoScanMsg = ref('')
const photoScanMissingRoots = ref<string[]>([])

const runPhotoFolderScan = async () => {
  if (!settings.value.photo_library_paths.trim()) return
  isScanningPhotoFolder.value = true
  photoScanMsg.value = ''
  photoScanMissingRoots.value = []
  try {
    const res = await $fetch<{
      success: boolean
      message: string
      missingRoots?: string[]
    }>('/api/photos/scan-folder', {
      method: 'POST',
      body: {
        paths: settings.value.photo_library_paths,
        savePaths: true
      }
    })
    photoScanMsg.value = res.message
    photoScanMissingRoots.value = res.missingRoots || []
    notify.success(t('settings.integrations.toast.photoScanCompleteTitle'), res.message)
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.photoScanFailedTitle'))
  } finally {
    isScanningPhotoFolder.value = false
  }
}

const testPushRawText = ref('')
const testPushAppName = ref('')
const isTestingPush = ref(false)
const parsedPushPreview = ref<{
  title: string
  amount: number
  payMethod: string
  category: string
  timestamp: string
} | null>(null)

const activeGuideTab = ref<'android' | 'ios' | 'oci'>('android')
const guideTabs = computed<{ value: 'android' | 'ios' | 'oci', label: string }[]>(() => [
  { value: 'android', label: t('settings.integrations.expense.guide.tabs.android') },
  { value: 'ios', label: t('settings.integrations.expense.guide.tabs.ios') },
  { value: 'oci', label: t('settings.integrations.expense.guide.tabs.oci') }
])

const pushSamples = computed(() => [
  { label: t('settings.integrations.expense.samples.samsungPay'), appName: 'Samsung Wallet', text: '[삼성페이] 신한카드 5,500원 결제 완료 스타벅스 강남역점' },
  { label: t('settings.integrations.expense.samples.naverPay'), appName: '네이버페이', text: '[네이버페이] 15,000원 현장결제(을지면옥 평양냉면)' },
  { label: t('settings.integrations.expense.samples.toss'), appName: '토스', text: '토스뱅크 체크카드 8,900원 결제 | GS25 강남역점' },
  { label: t('settings.integrations.expense.samples.hyundaiCard'), appName: '현대카드', text: '현대카드 ZERO 승인 28,000원 일시불 교보문고 강남점' }
])

const ociExpenseRelaySnippet = `// OCI 중계 서버(Express + better-sqlite3)에 추가할 결제 푸시 큐 라우트
db.exec(\`
  CREATE TABLE IF NOT EXISTS expense_pushes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_name TEXT,
    notification_title TEXT,
    notification_body TEXT,
    raw_text TEXT,
    merchant TEXT,
    amount REAL,
    pay_method TEXT,
    device_id TEXT,
    timestamp TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );
\`);

// 1) 스마트폰(MacroDroid / iOS 단축어) -> 중계기 저장
app.post('/api/expense', requireRelayToken, (req, res) => {
  const b = req.body || {};
  db.prepare(\`
    INSERT INTO expense_pushes
      (app_name, notification_title, notification_body, raw_text, merchant, amount, pay_method, device_id, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  \`).run(
    b.appName || '', b.notificationTitle || '', b.notificationBody || '',
    b.rawText || '', b.merchant || '', Number(b.amount) || 0,
    b.payMethod || b.card || '', b.deviceId || '', b.timestamp || new Date().toISOString()
  );
  res.json({ success: true });
});

// 2) 로컬 Waylog -> 중계기에서 미수신 결제 내역 가져오기
app.get('/api/expenses', requireRelayToken, (req, res) => {
  const since = String(req.query.since || '');
  const limit = Math.min(500, Number(req.query.limit) || 200);
  const rows = since
    ? db.prepare('SELECT * FROM expense_pushes WHERE created_at > ? ORDER BY created_at ASC LIMIT ?').all(since, limit)
    : db.prepare('SELECT * FROM expense_pushes ORDER BY created_at ASC LIMIT ?').all(limit);
  res.json({ success: true, expenses: rows });
});`

const webhookEndpointUrl = computed(() => {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/expense?token=${settings.value.expense_webhook_token}`
  }
  return `/api/sync/expense?token=${settings.value.expense_webhook_token}`
})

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

const copyWebhookUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(webhookEndpointUrl.value)
    notify.success(t('settings.integrations.toast.copiedTitle'), t('settings.integrations.toast.webhookUrlCopied'))
  }
}

const copyOciSnippet = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(ociExpenseRelaySnippet)
    notify.success(t('settings.integrations.toast.ociSnippetCopiedTitle'), t('settings.integrations.toast.ociSnippetCopiedDesc'))
  }
}

const applyPushSample = (sample: { label: string, appName: string, text: string }) => {
  testPushRawText.value = sample.text
  testPushAppName.value = sample.appName
  parsedPushPreview.value = null
}

const runPushTest = async (mode: 'preview' | 'save') => {
  if (!testPushRawText.value.trim()) return
  isTestingPush.value = true
  try {
    const res = await $fetch<{
      success: boolean
      parsed: { title: string, amount: number, payMethod: string, category: string, timestamp: string }
      message?: string
    }>('/api/settings/expense-test', {
      method: 'POST',
      body: {
        mode,
        rawText: testPushRawText.value,
        appName: testPushAppName.value
      }
    })
    parsedPushPreview.value = res.parsed
    if (mode === 'save') {
      notify.success(t('settings.integrations.toast.expenseSavedTitle'), res.message || t('settings.integrations.toast.expenseSavedFallback'))
    }
  } catch (err) {
    notify.fromError(
      err,
      mode === 'save' ? t('settings.integrations.toast.expenseSaveFailedTitle') : t('settings.integrations.toast.parseTestFailedTitle')
    )
  } finally {
    isTestingPush.value = false
  }
}
</script>
