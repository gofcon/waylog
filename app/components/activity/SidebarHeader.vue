<template>
  <header class="shrink-0 pb-2.5 border-b border-default flex items-center justify-between gap-2">
    <div class="flex items-center gap-1 min-w-0">
      <GIconText
        as="h2"
        :icon="icon"
        icon-class="text-gof-600 dark:text-gof-300"
        class="text-sm font-bold text-highlighted"
      >
        {{ title }}
      </GIconText>
      <GHint v-if="hint" :text="hint" class="shrink-0" />
    </div>

    <span class="text-xs font-medium text-muted tabular-nums shrink-0">
      {{ countText ?? $t('activity.sidebar.itemCount', { count }) }}
    </span>
  </header>
</template>

<script setup lang="ts">
/** 활동 화면 왼쪽 패널 공통 상단 헤더 (아이콘 · 제목 · 건수) */
defineProps<{
  icon: string
  title: string
  count: number
  /** 기본 '{count}건' 대신 쓸 단위 문구 (예: 사진 '{count}장') */
  countText?: string
  /** 제목 옆 도움말 툴팁 */
  hint?: string
}>()
</script>
