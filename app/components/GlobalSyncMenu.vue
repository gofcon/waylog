<template>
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
</template>

<script setup lang="ts">
const { isDesktop } = useAppPanels()
const { allSyncMenuItems, isAnySyncing } = useActivitySync()
// 저장소 방식(gsync · 직접 등록)에 따라 사진 올리기 메뉴를 보일지 정하므로 미리 읽어 둠
useUserStorage()
</script>
