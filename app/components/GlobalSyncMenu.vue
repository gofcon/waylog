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
      label="동기화"
      :ui="{
        leadingIcon: 'size-5 lg:size-3.5',
        label: 'sr-only lg:not-sr-only'
      }"
      aria-label="활동 데이터 동기화"
      title="장소 GPS · 사진 · 결제 푸시 · Chrome 웹 기록 동기화"
    />
  </UDropdownMenu>
</template>

<script setup lang="ts">
const { isDesktop } = useAppPanels();
const { allSyncMenuItems, isAnySyncing } = useActivitySync();
</script>
