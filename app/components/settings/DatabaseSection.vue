<template>
  <UContainer as="section" class="space-y-6">
    <GSectionHeader
      :title="$t('settings.database.title')"
      :tooltip="$t('settings.database.description')"
      icon="i-lucide-database"
      icon-class="text-gof-600 dark:text-gof-300"
    />

    <USeparator />

    <GSection variant="card" divided>
      <GSettingRow
        :label="$t('settings.database.dbTargetTitle')"
        :description="runtimeInfo?.dbTargetLabel || $t('settings.database.dbTargetFallback')"
        icon="i-lucide-database"
        :ui="{ description: 'font-mono text-xs' }"
      >
        <UBadge color="success" variant="subtle" size="sm">
          {{ runtimeInfo?.isCloudDb ? $t('settings.database.cloudDbConnected') : $t('settings.database.localDbConnected') }}
        </UBadge>
      </GSettingRow>

      <GSettingRow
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
      </GSettingRow>

      <GSettingRow
        :label="$t('settings.database.markdownExportTitle')"
        :tooltip="$t('settings.database.markdownExportDesc')"
        icon="i-lucide-file-down"
      >
        <UButton
          size="sm"
          color="primary"
          variant="subtle"
          icon="i-lucide-download"
          :loading="isExporting"
          @click="exportMarkdownAll"
        >
          {{ $t('settings.database.exportAllButton') }}
        </UButton>
      </GSettingRow>
    </GSection>
  </UContainer>
</template>

<script setup lang="ts">
import type { RuntimeInfoState } from '#shared/types/domain'

defineProps<{
  runtimeInfo?: RuntimeInfoState
}>()

const { isExporting, exportMarkdownAll } = useMarkdownExport()
</script>
