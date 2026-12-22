<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.integrations.syncWebhook.title')"
      :tooltip="$t('settings.integrations.syncWebhook.tooltip')"
      icon="i-lucide-webhook"
      icon-class="text-gof-600 dark:text-gof-300"
    />

    <USeparator />

    <!-- 다른 앱(gsync 등)이 호출하면 GPS · 개인 저장소의 타임라인 · 사진 · 메모 동기화 실행 -->
    <SettingsIntegrationsSyncWebhook />
  </UContainer>
</template>
