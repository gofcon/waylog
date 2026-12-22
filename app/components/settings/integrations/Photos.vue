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
          :color="mode === 'none' ? 'neutral' : 'success'"
          variant="subtle"
          size="sm"
          :icon="mode === 'gsync' ? 'i-lucide-link' : mode === 'manual' ? 'i-lucide-hard-drive' : undefined"
        >
          {{ $t(`settings.integrations.photos.modeBadge.${mode}`) }}
        </UBadge>
        <UButton
          v-if="mode !== 'none'"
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

    <GLoading v-if="pending && !state" variant="inline" size="xs" />

    <!-- 개인 저장소가 없음 -->
    <GBlockSettingRow
      v-else-if="mode === 'none'"
      :label="$t('settings.integrations.photos.s3NotConfiguredTitle')"
      :description="$t('settings.integrations.photos.s3NotConfiguredDesc')"
      icon="i-lucide-hard-drive"
      :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
    >
      <UButton
        to="/settings?tab=storage"
        size="sm"
        color="neutral"
        variant="outline"
        icon="i-lucide-arrow-right"
      >
        {{ $t('settings.integrations.photos.goToStorage') }}
      </UButton>
    </GBlockSettingRow>

    <template v-else>
      <!-- 저장소 사진 폴더 조회 (gsync · 직접 등록 공통) -->
      <GBlockSettingRow
        :label="$t('settings.integrations.photos.folderLabel')"
        :description="mode === 'gsync' ? $t('settings.integrations.photos.folderDescGsync') : $t('settings.integrations.photos.folderDescManual')"
        icon="i-lucide-folder-search"
        :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <div class="flex items-center gap-1.5 min-w-0">
          <code class="font-mono text-[11px] text-toned truncate min-w-0 hidden lg:inline">{{ state?.paths.photos || '/' }}</code>
          <UButton
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-scan-search"
            :loading="isSyncingPhotos"
            :disabled="!state?.hasSecret"
            @click="triggerS3PhotoScan()"
          >
            {{ $t('settings.integrations.photos.scanButton') }}
          </UButton>
        </div>
      </GBlockSettingRow>

      <!-- 직접 업로드: 직접 등록한 저장소만. gsync 는 읽기 전용 키라 휴대폰의 gsync 앱이 올림 -->
      <GBlockSettingRow
        v-if="mode === 'manual'"
        :label="$t('settings.integrations.photos.localUploadLabel')"
        :description="$t('settings.integrations.photos.localUploadDesc')"
        icon="i-lucide-upload"
        :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <UButton
          size="sm"
          color="primary"
          variant="soft"
          icon="i-lucide-upload"
          :disabled="!canUpload"
          @click="openPhotoUploadModal()"
        >
          {{ $t('settings.integrations.photos.uploadNowButton') }}
        </UButton>
      </GBlockSettingRow>
      <p v-else class="py-3 text-[11px] text-muted">
        {{ $t('settings.integrations.photos.readOnlyUpload') }}
      </p>
    </template>
  </GBlockSection>
</template>

<script setup lang="ts">
const { openPhotoUploadModal, triggerS3PhotoScan, isSyncingPhotos } = useActivitySync()

// 사진은 개인 저장소의 사진 폴더에서 읽음. gsync 연결이면 조회만, 직접 등록이면 조회 + 앱에서 올리기
const { state, pending, mode, canUpload } = useUserStorage()
</script>
