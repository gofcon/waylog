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

    <!-- 동기화 알림 웹훅 (다른 앱이 호출하면 GPS·타임라인·사진 동기화 실행) -->
    <SettingsIntegrationsSyncWebhook />

    <!-- 외부 지도 장소 가져오기 (1. 파일 업로드 · 2. URL 경로 입력) -->
    <SettingsIntegrationsPlacesImport />

    <!-- 사진 연동 (1. 직접 업로드 · 2. 로컬/Google Drive 폴더 · 3. 스마트폰 자동 백업) -->
    <SettingsIntegrationsPhotos v-model:settings="settings" :runtime-info="runtimeInfo" />

    <!-- Google Chrome 방문 기록 -->
    <SettingsIntegrationsChrome v-model:settings="settings" />

    <!-- 카드 결제 / Pay 푸시 (1. 수동 입력 · 2. 파일 업로드 · 3. 폰 자동 백업) -->
    <SettingsIntegrationsExpense v-model:settings="settings" :is-admin="isAdmin" />

    <!-- 개인 메모 연동 (Telegram · WhatsApp) -->
    <SettingsIntegrationsMemo :is-admin="isAdmin" @go-to-whatsapp-admin="emit('goToWhatsappAdmin')" />
  </UContainer>
</template>

<script setup lang="ts">
import type { RuntimeInfoState, SettingsFormState } from '#shared/types/domain'

const settings = defineModel<SettingsFormState>('settings', { required: true })

defineProps<{
  runtimeInfo?: RuntimeInfoState
  isSaving?: boolean
  isAdmin?: boolean
}>()

const emit = defineEmits<{
  save: []
  goToWhatsappAdmin: []
}>()
</script>
