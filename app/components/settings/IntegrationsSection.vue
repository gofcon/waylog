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

    <!-- 동기화 알림 웹훅 (다른 앱이 호출하면 GPS · 개인 저장소의 타임라인 · 사진 · 메모 동기화 실행) -->
    <SettingsIntegrationsSyncWebhook />

    <!-- 외부 지도 장소 가져오기 (1. 파일 업로드 · 2. URL 경로 입력) -->
    <SettingsIntegrationsPlacesImport />

    <!-- 사진 직접 업로드. 저장소 사진은 개인 저장소 사진 폴더에서 -->
    <SettingsIntegrationsPhotos />

    <!-- Google Chrome 방문 기록 -->
    <SettingsIntegrationsChrome v-model:settings="settings" />
  </UContainer>
</template>

<script setup lang="ts">
import type { SettingsFormState } from '#shared/types/domain'

const settings = defineModel<SettingsFormState>('settings', { required: true })

defineProps<{
  isSaving?: boolean
}>()

const emit = defineEmits<{
  save: []
}>()
</script>
