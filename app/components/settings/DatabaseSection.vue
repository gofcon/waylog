<template>
  <GBlockSection
    :title="$t('settings.database.title')"
    :tooltip="$t('settings.database.description')"
    icon="i-lucide-database"
    icon-class="text-gof-600 dark:text-gof-300"
    variant="plain"
    :ui="{ title: 'text-xl', header: 'pb-3 border-b border-default', body: 'gap-6' }"
  >
    <!-- 1. 데이터베이스 및 스토리지 연결 상태 -->
    <GBlockSection variant="card" divided>
      <GBlockSettingRow
        :label="$t('settings.database.dbTargetTitle')"
        :description="runtimeInfo?.dbTargetLabel || $t('settings.database.dbTargetFallback')"
        icon="i-lucide-database"
        :ui="{ description: 'font-mono text-xs' }"
      >
        <UBadge color="success" variant="subtle" size="sm">
          {{ runtimeInfo?.isCloudDb ? $t('settings.database.cloudDbConnected') : $t('settings.database.localDbConnected') }}
        </UBadge>
      </GBlockSettingRow>

      <GBlockSettingRow
        :label="$t('settings.database.photoStorageTitle')"
        :description="
          runtimeInfo?.s3Configured
            ? $t('settings.database.s3ConfiguredDesc', { bucket: runtimeInfo.s3Bucket })
            : $t('settings.database.s3UnconfiguredDesc')
        "
        icon="i-lucide-hard-drive"
        :ui="{ description: 'font-mono text-xs' }"
      >
        <UBadge
          :color="runtimeInfo?.s3Configured ? 'success' : 'neutral'"
          variant="subtle"
          size="sm"
        >
          {{ runtimeInfo?.s3Configured ? $t('settings.database.s3ActiveBadge') : $t('settings.database.localStorageBadge') }}
        </UBadge>
      </GBlockSettingRow>
    </GBlockSection>

    <!-- 2. Obsidian 호환 Markdown ZIP 내보내기 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.export.title')"
      :tooltip="$t('settings.export.description')"
      icon="i-lucide-download"
    >
      <div class="space-y-4">
        <GBlockSettingRow
          :label="$t('settings.export.zipDownloadTitle')"
          icon="i-lucide-archive"
          :ui="{ root: 'py-0', description: 'text-xs' }"
        >
          <template #description>
            {{ $t('settings.export.zipDownloadDescPrefix') }}<code>YYYY-MM-DD.md</code>{{ $t('settings.export.zipDownloadDescSuffix') }}
          </template>

          <UButton
            size="sm"
            color="primary"
            variant="solid"
            icon="i-lucide-download"
            :loading="isExporting"
            @click="exportMarkdownAll"
          >
            {{ $t('settings.export.downloadButton') }}
          </UButton>
        </GBlockSettingRow>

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
      </div>
    </GBlockSection>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { RuntimeInfoState } from '#shared/types/domain'

defineProps<{
  runtimeInfo?: RuntimeInfoState
}>()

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
