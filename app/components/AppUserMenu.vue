<script setup lang="ts">
const { isExporting, exportMarkdownAll } = useMarkdownExport();
</script>

<template>
  <div class="flex items-center gap-1.5">
    <HeaderDateControl />

    <UTooltip text="모든 일기를 Obsidian 호환 Markdown(.md) 파일로 다운로드">
      <UButton
        color="neutral"
        variant="ghost"
        icon="i-lucide-download"
        size="sm"
        :loading="isExporting"
        aria-label="MD 내보내기"
        @click="exportMarkdownAll"
      >
        <span class="hidden lg:inline">MD 내보내기</span>
      </UButton>
    </UTooltip>

    <AuthUserMenu />
  </div>
</template>
