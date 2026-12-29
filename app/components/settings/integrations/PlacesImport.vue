<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.integrations.places.cardTitle')"
    :tooltip="$t('settings.integrations.places.description')"
    icon="i-lucide-map-pin-plus"
    icon-class="text-primary-strong"
    divided
    :ui="{ body: 'text-xs' }"
  >
    <!-- 공통: 묶음 이름 · 반경 -->
    <div class="grid gap-3 py-3 lg:grid-cols-[1fr_10rem]">
      <UFormField
        v-if="canGroup"
        :label="$t('settings.integrations.places.groupLabel')"
        :help="$t('settings.integrations.places.groupHelp')"
        size="sm"
      >
        <UInput
          v-model="groupName"
          icon="i-lucide-layers"
          class="w-full"
          :maxlength="40"
          :placeholder="$t('settings.integrations.places.groupPlaceholder')"
        />
      </UFormField>
      <UFormField
        :label="$t('settings.integrations.places.radiusLabel')"
        :help="$t('settings.integrations.places.radiusHelp')"
        size="sm"
      >
        <UInputNumber
          v-model="importRadius"
          class="w-full"
          :min="10"
          :max="1000"
          :step="10"
        />
      </UFormField>
    </div>

    <!-- 1. 파일 업로드 -->
    <GBlockSettingRow
      :label="$t('settings.integrations.places.fileRowLabel')"
      :description="$t('settings.integrations.places.fileRowDesc')"
      icon="i-lucide-file-up"
      :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <input
        ref="placeFileInputRef"
        type="file"
        accept=".json,.csv,.geojson"
        class="hidden"
        @change="handlePlaceFileUpload"
      >
      <div class="flex flex-wrap items-center justify-end gap-1.5">
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-file-down"
          @click="downloadPlaceCsvTemplate"
        >
          {{ $t('settings.integrations.places.fileTemplateButton') }}
        </UButton>
        <UButton
          size="sm"
          color="primary"
          variant="soft"
          icon="i-lucide-file-up"
          :loading="isImportingPlaceFile"
          :title="$t('settings.integrations.places.fileButtonTitle')"
          @click="triggerPlaceFileInput"
        >
          {{ $t('settings.integrations.places.fileButton') }}
        </UButton>
      </div>
    </GBlockSettingRow>

    <!-- 2. URL 경로 입력 -->
    <div class="py-3 space-y-2.5">
      <GBlockSettingRow
        :label="$t('settings.integrations.places.urlRowLabel')"
        :description="$t('settings.integrations.places.urlRowDesc')"
        icon="i-lucide-link-2"
        :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <UButton
          size="sm"
          color="primary"
          variant="soft"
          icon="i-lucide-download-cloud"
          :loading="isImportingPlaceUrl"
          :disabled="!importPlaceUrlInput.trim()"
          @click="importPlacesFromUrl"
        >
          {{ $t('settings.integrations.places.importButton') }}
        </UButton>
      </GBlockSettingRow>

      <UInput
        v-model="importPlaceUrlInput"
        icon="i-lucide-link-2"
        size="sm"
        class="w-full"
        :placeholder="$t('settings.integrations.places.urlPlaceholder')"
        @paste="handleImportPlaceUrlPaste"
        @keyup.enter="importPlacesFromUrl"
      />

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
              <NuxtLink to="/settings?tab=geocoding" class="font-bold text-primary-strong hover:underline">
                {{ $t('settings.integrations.places.tipGeocodingLink') }}
              </NuxtLink>
            </template>
          </i18n-t>
        </template>
      </UAlert>
    </div>
  </GBlockSection>
</template>

<script setup lang="ts">
import { DEFAULT_RADIUS_METERS } from '~/composables/usePlaceTableRows'

const { t } = useI18n()
const notify = useNotify()
const { invalidatePlaceGroups } = useMapBase()

const importPlaceUrlInput = ref('')
const isImportingPlaceUrl = ref(false)
const isImportingPlaceFile = ref(false)
const placeFileInputRef = ref<HTMLInputElement | null>(null)
const placeImportMsg = ref('')
const groupName = ref('')
// 묶음은 모든 사용자의 지도에 나오므로 관리자만 만듦
const { data: groupAccess } = useLazyFetch<{ isAdmin: boolean }>('/api/settings/place-groups')
const canGroup = computed(() => Boolean(groupAccess.value?.isAdmin))
const importRadius = ref(DEFAULT_RADIUS_METERS)

const groupOptions = () => ({
  groupName: groupName.value.trim(),
  radius: importRadius.value || DEFAULT_RADIUS_METERS
})

/** 공공데이터 CSV 는 EUC-KR 인 경우가 많아 UTF-8 로 읽히지 않으면 EUC-KR 로 읽음 */
const readPlaceFile = async (file: File) => {
  const bytes = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

const triggerPlaceFileInput = () => {
  placeFileInputRef.value?.click()
}

const downloadPlaceCsvTemplate = () => {
  const csvRows = [
    '장소명,위도,경도,주소',
    '광화문 광장,37.572441,126.976895,서울특별시 종로구 세종대로 172',
    '강남역,37.497942,127.027621,서울특별시 강남구 강남대로 지하 396'
  ]
  const blob = new Blob([`\uFEFF${csvRows.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'glog-places-template.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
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
    const text = await readPlaceFile(file)
    const res = await $fetch<{
      success: boolean
      message: string
      folderName: string
    }>('/api/settings/import-places', {
      method: 'POST',
      body: {
        fileContent: text,
        fileName: file.name,
        ...groupOptions()
      }
    })
    invalidatePlaceGroups()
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
      body: { url, ...groupOptions() }
    })
    invalidatePlaceGroups()
    placeImportMsg.value = `[${res.folderName}] ${res.message}`
    notify.success(t('settings.integrations.toast.placeImportCompleteTitle', { folderName: res.folderName }), res.message)
    importPlaceUrlInput.value = ''
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.placeImportFailedTitle'))
  } finally {
    isImportingPlaceUrl.value = false
  }
}
</script>
