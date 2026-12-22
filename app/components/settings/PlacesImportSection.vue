<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.nav.items.placesImport')"
      :tooltip="$t('settings.integrations.places.description')"
      icon="i-lucide-map-pin-plus"
      icon-class="text-gof-600 dark:text-gof-300"
    />

    <USeparator />

    <!-- 1. 파일 업로드 · 2. URL 경로 입력 (네이버 · 구글) -->
    <SettingsIntegrationsPlacesImport />
  </UContainer>
</template>
