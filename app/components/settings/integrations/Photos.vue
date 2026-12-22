<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.integrations.photos.localSectionTitle')"
    :tooltip="$t('settings.integrations.photos.localSectionDesc')"
    icon="i-lucide-images"
    icon-class="text-primary"
    divided
    :ui="{ body: 'text-xs' }"
  >
    <template #actions>
      <div class="flex items-center gap-1.5 flex-wrap">
        <UBadge
          :color="storage?.configured ? 'success' : 'neutral'"
          variant="subtle"
          size="sm"
        >
          {{ storage?.configured
            ? $t('settings.integrations.photos.storageFolderBadge', { folder: storage.paths.photos || '/' })
            : $t('settings.integrations.photos.s3NotConfiguredBadge') }}
        </UBadge>
        <UButton
          v-if="storage?.configured"
          to="/activity/photos"
          size="xs"
          color="primary"
          variant="soft"
          icon="i-lucide-arrow-right"
        >
          {{ $t('settings.integrations.photos.goToActivityPhotos') }}
        </UButton>
      </div>
    </template>

    <!-- 1. 직접 업로드 (개인 저장소 사진 폴더로) -->
    <GBlockSettingRow
      :label="$t('settings.integrations.photos.localUploadLabel')"
      :description="storage?.readOnly ? $t('settings.integrations.photos.readOnlyUpload') : $t('settings.integrations.photos.localUploadDesc')"
      icon="i-lucide-upload"
      :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <UButton
        size="sm"
        color="primary"
        variant="soft"
        icon="i-lucide-upload"
        :disabled="storage?.readOnly"
        @click="openPhotoUploadModal()"
      >
        {{ $t('settings.integrations.photos.uploadNowButton') }}
      </UButton>
    </GBlockSettingRow>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { UserStorageState } from '#shared/types/domain'

const { openPhotoUploadModal } = useActivitySync()

// 사진은 개인 저장소의 사진 폴더에서 읽음 (설정 > 개인 저장소)
const { data: storage } = useLazyFetch<UserStorageState>('/api/user/storage', {
  key: 'waylog-user-storage'
})
</script>
