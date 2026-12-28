<template>
  <div class="inline-flex items-center gap-1.5">
    <!-- Android 폰에서 GSync / GTrace 앱 동기화 바로 실행 버튼 -->
    <UButton
      v-if="showGsyncQuickButton"
      color="neutral"
      variant="soft"
      size="xs"
      class="lg:h-[30px] lg:px-2.5"
      icon="i-lucide-folder-sync"
      :label="storageProvider === 'gtrace' ? $t('sync.gtraceAppShort') : $t('sync.gsyncAppShort')"
      :ui="{
        leadingIcon: 'size-5 lg:size-3.5',
        label: 'sr-only lg:not-sr-only'
      }"
      :aria-label="storageProvider === 'gtrace' ? $t('sync.gtraceAppSync') : $t('sync.gsyncAppSync')"
      :title="storageProvider === 'gtrace' ? $t('sync.gtraceAppTooltip') : $t('sync.gsyncAppTooltip')"
      @click="triggerGsyncAppSync()"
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
  storageProvider,
  isAndroidDevice,
  isGsyncLinked,
  triggerGsyncAppSync
} = useActivitySync()
// 저장소 방식(gsync · 직접 등록)에 따라 사진 올리기 메뉴를 보일지 정하므로 미리 읽어 둠
useUserStorage()

const showGsyncQuickButton = computed(() => isAndroidDevice.value && isGsyncLinked.value)
</script>
