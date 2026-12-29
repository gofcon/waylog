<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.integrations.title')"
      :tooltip="$t('settings.integrations.description')"
      icon="i-lucide-images"
      icon-class="text-gof-600 dark:text-gof-300"
    />

    <USeparator />

    <!-- 저장소 사진 조회 · 업로드 -->
    <SettingsIntegrationsPhotos />
  </UContainer>
</template>
