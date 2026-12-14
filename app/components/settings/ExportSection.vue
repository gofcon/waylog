<template>
  <UContainer as="section" class="space-y-6">
    <GSectionHeader
      :title="$t('settings.export.title')"
      :tooltip="$t('settings.export.description')"
      icon="i-lucide-download"
    />

    <USeparator />

    <GSection variant="card" divided>
      <GSettingRow
        :label="$t('settings.export.zipDownloadTitle')"
        icon="i-lucide-archive"
        :ui="{ description: 'text-xs' }"
      >
        <template #description>
          {{ $t('settings.export.zipDownloadDescPrefix') }}<code>YYYY-MM-DD.md</code>{{ $t('settings.export.zipDownloadDescSuffix') }}
        </template>

        <UButton
          size="md"
          color="primary"
          variant="solid"
          icon="i-lucide-download"
          :loading="isExporting"
          @click="exportMarkdownAll"
        >
          {{ $t('settings.export.downloadButton') }}
        </UButton>
      </GSettingRow>
    </GSection>

    <UPageGrid class="grid-cols-1 lg:grid-cols-3 gap-3">
      <UPageCard
        v-for="feature in exportFeatures"
        :key="feature.key"
        variant="soft"
        :icon="feature.icon"
        :title="feature.title"
        :ui="{
          container: 'p-3.5!',
          leadingIcon: feature.iconClass,
          title: 'text-xs font-bold',
          description: 'text-[11px] mt-1'
        }"
      >
        <template #description>
          <template v-if="feature.hasDateCode">
            {{ $t('settings.export.featureDailyDescPrefix') }}<code>YYYY-MM-DD.md</code>{{ $t('settings.export.featureDailyDescSuffix') }}
          </template>
          <template v-else>
            {{ feature.description }}
          </template>
        </template>
      </UPageCard>
    </UPageGrid>
  </UContainer>
</template>

<script setup lang="ts">
const { t } = useI18n()
const { isExporting, exportMarkdownAll } = useMarkdownExport()

const exportFeatures = computed(() => [
  {
    key: 'obsidian',
    icon: 'i-lucide-file-text',
    iconClass: 'text-primary-500',
    title: t('settings.export.featureObsidianTitle'),
    description: t('settings.export.featureObsidianDesc'),
    hasDateCode: false
  },
  {
    key: 'daily',
    icon: 'i-lucide-calendar-check',
    iconClass: 'text-primary-500',
    title: t('settings.export.featureDailyTitle'),
    description: '',
    hasDateCode: true
  },
  {
    key: 'utf8',
    icon: 'i-lucide-shield-check',
    iconClass: 'text-gof-600 dark:text-gof-300',
    title: t('settings.export.featureUtf8Title'),
    description: t('settings.export.featureUtf8Desc'),
    hasDateCode: false
  }
])
</script>
