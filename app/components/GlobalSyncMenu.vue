<template>
  <div class="inline-flex items-center gap-1.5 xl:shrink-0 xl:whitespace-nowrap">
    <!-- Android 폰에서 GTrace 앱 동기화 바로 실행 버튼 -->
    <UButton
      v-if="showGtraceQuickButton"
      color="neutral"
      variant="soft"
      size="xs"
      class="lg:h-[30px] lg:px-2.5"
      icon="i-lucide-folder-sync"
      :label="$t('sync.gtraceAppShort')"
      :ui="{
        leadingIcon: 'size-5 lg:size-3.5',
        label: 'sr-only lg:not-sr-only'
      }"
      :aria-label="$t('sync.gtraceAppSync')"
      :title="$t('sync.gtraceAppTooltip')"
      @click="triggerGtraceAppSync()"
    />

    <UDropdownMenu :items="allSyncMenuItems">
      <UButton
        color="primary"
        variant="solid"
        size="xs"
        class="lg:h-[30px] lg:px-2.5"
        icon="i-lucide-refresh-cw"
        :trailing-icon="isDesktop ? 'i-lucide-chevron-down' : undefined"
        :loading="isAnySyncing"
        :label="$t('sync.button')"
        :ui="{
          leadingIcon: 'size-5 lg:size-3.5',
          label: 'sr-only lg:not-sr-only'
        }"
        :aria-label="$t('sync.ariaLabel')"
        :title="$t('sync.tooltip')"
      />
    </UDropdownMenu>
  </div>
</template>

<script setup lang="ts">
const { isDesktop } = useAppPanels()
const {
  allSyncMenuItems,
  isAnySyncing,
  isAndroidDevice,
  isStorageConfigured,
  triggerGtraceAppSync
} = useActivitySync()
// 저장소에 쓸 수 있는지에 따라 사진 올리기 메뉴를 보일지 정하므로 미리 읽어 둠
useUserStorage()

const showGtraceQuickButton = computed(() => isAndroidDevice.value && isStorageConfigured.value)
</script>
