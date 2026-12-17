<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.integrations.chrome.title')"
    :tooltip="$t('settings.integrations.chrome.description')"
    icon="i-lucide-globe"
    icon-class="text-gof-600 dark:text-gof-300"
    :ui="settings.chrome_enabled ? { body: 'space-y-3 text-xs' } : { header: 'border-b-0', body: 'hidden' }"
  >
    <template #actions>
      <USwitch v-model="settings.chrome_enabled" color="primary" />
    </template>

    <GBlockSettingRow
      v-if="settings.chrome_enabled"
      stacked
      :label="$t('settings.integrations.chrome.pathLabel')"
      :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <template #description>
        <i18n-t keypath="settings.integrations.chrome.hint" tag="span">
          <template #path>
            <strong>{{ $t('settings.integrations.chrome.hintPath') }}</strong>
          </template>
        </i18n-t>
      </template>

      <div class="w-full flex flex-wrap items-center gap-2">
        <UInput
          v-model="settings.chrome_path"
          :placeholder="$t('settings.integrations.chrome.pathPlaceholder')"
          size="sm"
          class="flex-1 min-w-[220px] font-mono"
        />
        <UButton
          to="/activity/browse"
          size="sm"
          color="primary"
          variant="soft"
          icon="i-lucide-arrow-right"
        >
          {{ $t('settings.integrations.syncFromActivity') }}
        </UButton>
      </div>
    </GBlockSettingRow>
  </GBlockSection>
</template>

<script setup lang="ts">
import type {
  SettingsFormState
} from '#shared/types/domain'

const settings = defineModel<SettingsFormState>('settings', { required: true })
</script>
