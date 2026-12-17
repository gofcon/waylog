<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.integrations.expense.title')"
    :tooltip="$t('settings.integrations.expense.description')"
    icon="i-lucide-credit-card"
    icon-class="text-warning-500"
    divided
    :ui="{ body: 'text-xs' }"
  >
    <template #actions>
      <div class="flex items-center gap-1.5 flex-wrap">
        <UBadge
          v-if="expenseWebhook.isAuthenticated && expenseWebhook.configured"
          :color="expenseWebhook.enabled ? 'success' : 'warning'"
          variant="soft"
          size="sm"
        >
          {{ expenseWebhook.enabled ? $t('settings.integrations.expense.personal.activeBadge') : $t('settings.integrations.expense.personal.pausedBadge') }}
        </UBadge>
        <UBadge
          v-if="expenseWebhook.isAuthenticated && expenseWebhook.receivedCount > 0"
          color="primary"
          variant="subtle"
          size="sm"
          :title="expenseWebhook.lastReceivedAt ? $t('settings.integrations.expense.personal.lastReceivedTooltip', { time: expenseWebhook.lastReceivedAt }) : undefined"
        >
          {{ $t('settings.integrations.expense.personal.receivedCountBadge', { count: f.number(expenseWebhook.receivedCount) }) }}
        </UBadge>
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
      </div>
    </template>

    <!-- 1. 수동 입력 (결제 알림 원문 즉시 등록) -->
    <div class="py-3 space-y-2.5">
      <GBlockSettingRow
        :label="$t('settings.integrations.expense.manualRowLabel')"
        :description="$t('settings.integrations.expense.manualRowDesc')"
        icon="i-lucide-keyboard"
        :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <UButton
          size="sm"
          color="primary"
          variant="soft"
          icon="i-lucide-plus-circle"
          :loading="isTestingPush"
          :disabled="!testPushRawText.trim()"
          @click="saveManualExpense"
        >
          {{ $t('settings.integrations.expense.saveToTimelineButton') }}
        </UButton>
      </GBlockSettingRow>

      <div class="flex flex-wrap items-center gap-1">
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
      </div>

      <UTextarea
        v-model="testPushRawText"
        :rows="2"
        :placeholder="$t('settings.integrations.expense.testPlaceholder')"
        size="sm"
        class="w-full"
      />
    </div>

    <!-- 2. 파일 업로드 (카드 이용내역 CSV / JSON / TXT 일괄 등록) -->
    <GBlockSettingRow
      :label="$t('settings.integrations.expense.fileRowLabel')"
      :description="$t('settings.integrations.expense.fileRowDesc')"
      icon="i-lucide-file-up"
      :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <div class="flex flex-col items-end gap-2">
        <input
          ref="expenseFileInputRef"
          type="file"
          accept=".csv,.tsv,.json,.txt"
          class="hidden"
          @change="handleExpenseFileUpload"
        >
        <div class="flex flex-wrap items-center justify-end gap-1.5">
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-file-down"
            @click="downloadExpenseCsvTemplate"
          >
            {{ $t('settings.integrations.expense.fileTemplateButton') }}
          </UButton>
          <UButton
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-file-up"
            :loading="isImportingExpenseFile"
            @click="triggerExpenseFileInput"
          >
            {{ $t('settings.integrations.expense.fileUploadButton') }}
          </UButton>
        </div>
        <p v-if="expenseFileImportMsg" class="text-[11px] text-primary-700 dark:text-primary-400">
          {{ expenseFileImportMsg }}
        </p>
      </div>
    </GBlockSettingRow>

    <!-- 3. 폰 자동 백업 (우측 수신 사용 스위치 + 접이식 스마트폰 설정 가이드) -->
    <div class="py-3 space-y-3">
      <GBlockSettingRow
        :label="$t('settings.integrations.expense.mobileRowLabel')"
        :description="$t('settings.integrations.expense.mobileRowDesc')"
        icon="i-lucide-smartphone"
        :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <USwitch
          v-if="expenseWebhook.isAuthenticated"
          :model-value="expenseWebhook.configured && expenseWebhook.enabled"
          color="primary"
          :disabled="isSavingExpenseWebhook || expenseWebhookPending"
          @update:model-value="handleExpenseWebhookToggle"
        />
      </GBlockSettingRow>

      <GLoading
        v-if="expenseWebhookPending"
        variant="inline"
        size="xs"
        :label="$t('settings.integrations.expense.personal.loading')"
      />

      <!-- 미로그인 안내 -->
      <UAlert
        v-else-if="!expenseWebhook.isAuthenticated"
        color="warning"
        variant="subtle"
        icon="i-lucide-log-in"
        :description="$t('settings.integrations.expense.personal.loginRequiredDesc')"
      />

      <!-- 접이식 스마트폰 자동 전송 설정 가이드 (웹훅 URL 포함) -->
      <UAccordion :items="expenseGuideAccordionItems" class="w-full">
        <template #content>
          <div class="pt-2 space-y-3 text-[11px] text-toned">
            <UFormField
              v-if="expenseWebhook.isAuthenticated && expenseWebhook.configured"
              :label="$t('settings.integrations.expense.personal.urlLabel')"
              :help="$t('settings.integrations.expense.personal.urlHelp')"
              size="xs"
            >
              <UInput
                :model-value="personalWebhookUrl"
                readonly
                size="sm"
                class="w-full font-mono"
                :ui="{ base: 'text-[11px] text-toned select-all' }"
              />
            </UFormField>

            <UAlert
              v-else-if="expenseWebhook.isAuthenticated && !expenseWebhook.configured"
              color="neutral"
              variant="soft"
              icon="i-lucide-info"
              :description="$t('settings.integrations.expense.personal.createHint')"
            />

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

            <!-- Android MacroDroid (원클릭 .macro 템플릿 다운로드) -->
            <article v-if="activeGuideTab === 'android'" class="space-y-3">
              <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 p-3 rounded-xl bg-muted/50 border border-default">
                <div class="space-y-1 min-w-0">
                  <p class="font-semibold text-highlighted">
                    {{ $t('settings.integrations.expense.guide.macroDownloadTitle') }}
                  </p>
                  <p class="text-muted">
                    {{ $t('settings.integrations.expense.guide.macroDownloadDesc', { count: KOREAN_PAY_APPS.length }) }}
                  </p>
                </div>
                <UButton
                  size="sm"
                  color="primary"
                  icon="i-lucide-download"
                  class="shrink-0"
                  :disabled="!activeExpenseWebhookUrl"
                  @click="downloadMacroDroidTemplate"
                >
                  {{ $t('settings.integrations.expense.guide.macroDownloadButton') }}
                </UButton>
              </div>

              <ol class="list-decimal list-inside space-y-1 text-muted">
                <li>{{ $t('settings.integrations.expense.guide.androidStep1') }}</li>
                <li>{{ $t('settings.integrations.expense.guide.androidStep2') }}</li>
                <li>{{ $t('settings.integrations.expense.guide.androidStep3') }}</li>
              </ol>

              <UAccordion :items="androidManualItems">
                <template #content>
                  <div class="pt-2 space-y-2">
                    <i18n-t keypath="settings.integrations.expense.guide.androidManualDesc" tag="p" class="text-muted">
                      <template #trigger>
                        <strong>{{ $t('settings.integrations.expense.guide.androidTrigger') }}</strong>
                      </template>
                      <template #action>
                        <strong>{{ $t('settings.integrations.expense.guide.androidAction') }}</strong>
                      </template>
                    </i18n-t>
                    <div class="relative">
                      <pre class="bg-elevated border border-default text-default p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{{ androidJsonSnippet }}</code></pre>
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="subtle"
                        icon="i-lucide-copy"
                        class="absolute top-2 right-2"
                        @click="copySnippet(androidJsonSnippet)"
                      >
                        {{ $t('settings.integrations.copy') }}
                      </UButton>
                    </div>
                  </div>
                </template>
              </UAccordion>
            </article>

            <!-- iOS Apple Pay (단축어 거래 자동화) -->
            <article v-else-if="activeGuideTab === 'ios'" class="space-y-3">
              <ol class="list-decimal list-inside space-y-1 text-muted">
                <li>
                  <i18n-t keypath="settings.integrations.expense.guide.iosStep1" tag="span">
                    <template #trigger>
                      <strong class="text-default">{{ $t('settings.integrations.expense.guide.iosTrigger') }}</strong>
                    </template>
                  </i18n-t>
                </li>
                <li>
                  <i18n-t keypath="settings.integrations.expense.guide.iosCommonStep2" tag="span">
                    <template #action>
                      <strong class="text-default">{{ $t('settings.integrations.expense.guide.iosAction') }}</strong>
                    </template>
                  </i18n-t>
                </li>
                <li>{{ $t('settings.integrations.expense.guide.iosCommonStep3') }}</li>
              </ol>

              <div class="overflow-x-auto rounded-xl border border-default">
                <table class="w-full text-left border-collapse">
                  <thead class="bg-muted/60 text-muted border-b border-default">
                    <tr>
                      <th class="px-3 py-1.5 font-semibold">
                        {{ $t('settings.integrations.expense.guide.iosTableKey') }}
                      </th>
                      <th class="px-3 py-1.5 font-semibold">
                        {{ $t('settings.integrations.expense.guide.iosTableType') }}
                      </th>
                      <th class="px-3 py-1.5 font-semibold">
                        {{ $t('settings.integrations.expense.guide.iosTableValue') }}
                      </th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-default">
                    <tr v-for="field in iosApplePayFields" :key="field.key">
                      <td class="px-3 py-2 font-mono font-semibold text-highlighted">
                        {{ field.key }}
                      </td>
                      <td class="px-3 py-2 text-muted">
                        {{ $t('settings.integrations.expense.guide.iosFieldTypeText') }}
                      </td>
                      <td class="px-3 py-2">
                        <div class="flex flex-wrap items-center gap-1">
                          <UBadge
                            color="info"
                            variant="soft"
                            size="xs"
                            icon="i-lucide-sparkles"
                          >
                            {{ field.variableChip }}
                          </UBadge>
                          <span v-if="field.subProperty" class="text-muted">
                            → <strong class="text-default">{{ field.subProperty }}</strong>
                          </span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p class="text-muted">
                {{ $t('settings.integrations.expense.guide.iosVariableChipHint') }}
              </p>
            </article>

            <!-- iOS 카드 문자 SMS (단축어 메시지 자동화) -->
            <article v-else class="space-y-3">
              <ol class="list-decimal list-inside space-y-1 text-muted">
                <li>
                  <i18n-t keypath="settings.integrations.expense.guide.iosSmsStep1" tag="span">
                    <template #trigger>
                      <strong class="text-default">{{ $t('settings.integrations.expense.guide.iosSmsTrigger') }}</strong>
                    </template>
                  </i18n-t>
                </li>
                <li>
                  <i18n-t keypath="settings.integrations.expense.guide.iosCommonStep2" tag="span">
                    <template #action>
                      <strong class="text-default">{{ $t('settings.integrations.expense.guide.iosAction') }}</strong>
                    </template>
                  </i18n-t>
                </li>
                <li>{{ $t('settings.integrations.expense.guide.iosCommonStep3') }}</li>
              </ol>

              <div class="overflow-x-auto rounded-xl border border-default">
                <table class="w-full text-left border-collapse">
                  <thead class="bg-muted/60 text-muted border-b border-default">
                    <tr>
                      <th class="px-3 py-1.5 font-semibold">
                        {{ $t('settings.integrations.expense.guide.iosTableKey') }}
                      </th>
                      <th class="px-3 py-1.5 font-semibold">
                        {{ $t('settings.integrations.expense.guide.iosTableType') }}
                      </th>
                      <th class="px-3 py-1.5 font-semibold">
                        {{ $t('settings.integrations.expense.guide.iosTableValue') }}
                      </th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-default">
                    <tr v-for="field in iosSmsFields" :key="field.key">
                      <td class="px-3 py-2 font-mono font-semibold text-highlighted">
                        {{ field.key }}
                      </td>
                      <td class="px-3 py-2 text-muted">
                        {{ $t('settings.integrations.expense.guide.iosFieldTypeText') }}
                      </td>
                      <td class="px-3 py-2">
                        <div class="flex flex-wrap items-center gap-1">
                          <UBadge
                            color="info"
                            variant="soft"
                            size="xs"
                            icon="i-lucide-sparkles"
                          >
                            {{ field.variableChip }}
                          </UBadge>
                          <span v-if="field.subProperty" class="text-muted">
                            → <strong class="text-default">{{ field.subProperty }}</strong>
                          </span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p class="text-muted">
                {{ $t('settings.integrations.expense.guide.iosVariableChipHint') }}
              </p>
              <p class="text-muted">
                {{ $t('settings.integrations.expense.guide.iosSmsHint') }}
              </p>
            </article>
          </div>
        </template>
      </UAccordion>

      <!-- 관리자 전용 레거시 공용 웹훅 토큰 / OCI 중계기 코드 -->
      <UAccordion v-if="isAdmin" :items="legacyExpenseItems" class="w-full">
        <template #content>
          <div class="pt-2 space-y-3 text-[11px] text-toned">
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <UFormField :label="$t('settings.integrations.expense.webhookUrlLabel')" size="xs">
                <div class="flex items-center gap-1.5">
                  <UInput
                    :model-value="legacyWebhookEndpointUrl"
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
                    @click="copyLegacyWebhookUrl"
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
          </div>
        </template>
      </UAccordion>
    </div>
  </GBlockSection>
</template>

<script setup lang="ts">
import type {
  SettingsFormState,
  UserExpenseWebhookState
} from '#shared/types/domain'
import {
  buildMacroDroidExpenseTemplate,
  buildMacroDroidFilename,
  KOREAN_PAY_APPS
} from '#shared/utils/macrodroidTemplate'

const settings = defineModel<SettingsFormState>('settings', { required: true })

defineProps<{
  isAdmin?: boolean
}>()

const { t } = useI18n()
const notify = useNotify()
const f = useFormat()

const testPushRawText = ref('')
const testPushAppName = ref('')
const isTestingPush = ref(false)

const EMPTY_EXPENSE_WEBHOOK: UserExpenseWebhookState = {
  isAuthenticated: false,
  configured: false,
  token: '',
  enabled: false,
  lastReceivedAt: null,
  receivedCount: 0
}

const {
  data: expenseWebhookData,
  pending: expenseWebhookPending,
  refresh: refreshExpenseWebhook
} = useLazyFetch<UserExpenseWebhookState>('/api/user/expense-webhook', {
  key: 'waylog-user-expense-webhook'
})

const expenseWebhook = computed<UserExpenseWebhookState>(() => expenseWebhookData.value || EMPTY_EXPENSE_WEBHOOK)
const isSavingExpenseWebhook = ref(false)
const expenseFileInputRef = ref<HTMLInputElement | null>(null)
const isImportingExpenseFile = ref(false)
const expenseFileImportMsg = ref('')

const expenseGuideAccordionItems = computed(() => [
  {
    label: t('settings.integrations.expense.guide.accordionTitle'),
    icon: 'i-lucide-book-open'
  }
])

const triggerExpenseFileInput = () => {
  expenseFileInputRef.value?.click()
}

const downloadExpenseCsvTemplate = () => {
  const today = new Date().toISOString().slice(0, 10)
  const csvRows = [
    '이용일시,가맹점명,이용금액,결제수단,분류,상태',
    `${today} 12:30,스타벅스 강남점,5800,삼성페이,cafe,승인`,
    `${today} 18:45,교보문고 광화문점,28000,현대카드,shopping,승인`,
    `${today} 19:20,김밥천국,9500,네이버페이,meal,승인`
  ]
  const blob = new Blob([`\uFEFF${csvRows.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'glog-expense-template.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const handleExpenseFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  isImportingExpenseFile.value = true
  expenseFileImportMsg.value = ''
  try {
    const fileContent = await file.text()
    const res = await $fetch<{
      success: boolean
      insertedCount: number
      message: string
    }>('/api/settings/import-expenses', {
      method: 'POST',
      body: {
        fileName: file.name,
        fileContent
      }
    })
    expenseFileImportMsg.value = res.message
    if (res.insertedCount > 0) {
      notify.success(t('settings.integrations.expense.fileImportSuccessTitle'), res.message)
    } else {
      notify.warning(t('settings.integrations.expense.fileImportSuccessTitle'), res.message)
    }
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.expense.fileImportFailedTitle'))
  } finally {
    isImportingExpenseFile.value = false
    if (target) target.value = ''
  }
}

const personalWebhookUrl = computed(() => {
  if (!expenseWebhook.value.token) return ''
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/expense?token=${expenseWebhook.value.token}`
  }
  return `/api/sync/expense?token=${expenseWebhook.value.token}`
})

const legacyWebhookEndpointUrl = computed(() => {
  if (!settings.value.expense_webhook_token) return ''
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/expense?token=${settings.value.expense_webhook_token}`
  }
  return `/api/sync/expense?token=${settings.value.expense_webhook_token}`
})

const activeExpenseWebhookUrl = computed(() => personalWebhookUrl.value || legacyWebhookEndpointUrl.value)

const handleExpenseWebhookToggle = async (nextEnabled: boolean) => {
  isSavingExpenseWebhook.value = true
  try {
    await $fetch('/api/user/expense-webhook', {
      method: 'PUT',
      body: { enabled: nextEnabled }
    })
    await refreshExpenseWebhook()
    notify.success(
      t('settings.integrations.expense.personal.toast.toggleSuccessTitle'),
      nextEnabled
        ? t('settings.integrations.expense.personal.toast.enabledDesc')
        : t('settings.integrations.expense.personal.toast.pausedDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.expense.personal.toast.saveFailedTitle'))
  } finally {
    isSavingExpenseWebhook.value = false
  }
}

const activeGuideTab = ref<'android' | 'ios' | 'iosSms'>('android')
const guideTabs = computed<{ value: 'android' | 'ios' | 'iosSms', label: string }[]>(() => [
  { value: 'android', label: t('settings.integrations.expense.guide.tabs.android') },
  { value: 'ios', label: t('settings.integrations.expense.guide.tabs.ios') },
  { value: 'iosSms', label: t('settings.integrations.expense.guide.tabs.iosSms') }
])

const androidManualItems = computed(() => [
  {
    label: t('settings.integrations.expense.guide.androidManualAccordion'),
    icon: 'i-lucide-code-2'
  }
])

const legacyExpenseItems = computed(() => [
  {
    label: t('settings.integrations.expense.guide.legacyAdminAccordion'),
    icon: 'i-lucide-shield'
  }
])

const androidJsonSnippet = `{
  "appName": "{not_app_name}",
  "notificationTitle": "{not_title}",
  "notificationBody": "{notification}"
}`

const iosApplePayFields = computed(() => [
  {
    key: 'merchant',
    variableChip: t('settings.integrations.expense.guide.iosShortcutInputChip'),
    subProperty: t('settings.integrations.expense.guide.iosPropMerchant')
  },
  {
    key: 'amount',
    variableChip: t('settings.integrations.expense.guide.iosShortcutInputChip'),
    subProperty: t('settings.integrations.expense.guide.iosPropAmount')
  },
  {
    key: 'payMethod',
    variableChip: t('settings.integrations.expense.guide.iosShortcutInputChip'),
    subProperty: t('settings.integrations.expense.guide.iosPropCard')
  }
])

const iosSmsFields = computed(() => [
  {
    key: 'rawSms',
    variableChip: t('settings.integrations.expense.guide.iosShortcutInputChip'),
    subProperty: t('settings.integrations.expense.guide.iosPropMessageContent')
  }
])

const downloadMacroDroidTemplate = () => {
  const url = activeExpenseWebhookUrl.value
  if (!url) {
    notify.warning(
      t('settings.integrations.expense.personal.toast.noUrlTitle'),
      t('settings.integrations.expense.personal.toast.noUrlDesc')
    )
    return
  }

  const macroJson = buildMacroDroidExpenseTemplate({
    webhookUrl: url,
    macroName: t('settings.integrations.expense.guide.macroFileTitle'),
    description: t('settings.integrations.expense.guide.macroFileDesc')
  })

  const blob = new Blob([JSON.stringify(macroJson, null, 2)], { type: 'application/json;charset=utf-8' })
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = buildMacroDroidFilename()
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(objectUrl)

  notify.success(
    t('settings.integrations.expense.guide.macroDownloadedTitle'),
    t('settings.integrations.expense.guide.macroDownloadedDesc', { filename: buildMacroDroidFilename() })
  )
}

const copyLegacyWebhookUrl = () => {
  if (navigator.clipboard && legacyWebhookEndpointUrl.value) {
    navigator.clipboard.writeText(legacyWebhookEndpointUrl.value)
    notify.success(t('settings.integrations.toast.copiedTitle'), t('settings.integrations.toast.webhookUrlCopied'))
  }
}

const copySnippet = (text: string) => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text)
    notify.success(t('settings.integrations.toast.copiedTitle'), t('settings.integrations.toast.snippetCopied'))
  }
}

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

const copyOciSnippet = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(ociExpenseRelaySnippet)
    notify.success(t('settings.integrations.toast.ociSnippetCopiedTitle'), t('settings.integrations.toast.ociSnippetCopiedDesc'))
  }
}

const applyPushSample = (sample: { label: string, appName: string, text: string }) => {
  testPushRawText.value = sample.text
  testPushAppName.value = sample.appName
}

const saveManualExpense = async () => {
  if (!testPushRawText.value.trim()) return
  isTestingPush.value = true
  try {
    const res = await $fetch<{
      success: boolean
      message?: string
    }>('/api/settings/expense-test', {
      method: 'POST',
      body: {
        mode: 'save',
        rawText: testPushRawText.value,
        appName: testPushAppName.value
      }
    })
    notify.success(t('settings.integrations.toast.expenseSavedTitle'), res.message || t('settings.integrations.toast.expenseSavedFallback'))
    testPushRawText.value = ''
    testPushAppName.value = ''
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.expenseSaveFailedTitle'))
  } finally {
    isTestingPush.value = false
  }
}
</script>
