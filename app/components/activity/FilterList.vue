<template>
  <section
    :class="[
      'flex flex-col gap-1',
      scrollable ? 'flex-1 min-h-0 overflow-hidden' : 'shrink-0'
    ]"
  >
    <header
      v-if="title"
      class="shrink-0 flex items-center justify-between gap-2 px-1.5 pb-1"
    >
      <h3 class="text-[11px] font-bold uppercase tracking-wider text-dimmed truncate">
        {{ title }}
      </h3>
      <span v-if="meta" class="text-[11px] font-mono text-muted tabular-nums shrink-0">
        {{ meta }}
      </span>
    </header>

    <nav
      :aria-label="title"
      :class="[
        'space-y-0.5',
        scrollable ? 'flex-1 min-h-0 overflow-y-auto pr-0.5 custom-scrollbar' : ''
      ]"
    >
      <UButton
        v-for="item in items"
        :key="item.id"
        size="sm"
        block
        :color="modelValue === item.id ? 'primary' : 'neutral'"
        :variant="modelValue === item.id ? 'soft' : 'ghost'"
        :aria-pressed="modelValue === item.id"
        :title="item.title"
        :class="[
          'justify-between gap-2 px-2.5 py-1.5 text-xs',
          modelValue === item.id ? 'font-bold' : 'font-normal text-toned'
        ]"
        @click="emit('update:modelValue', item.id)"
      >
        <GIconText
          :icon="item.icon"
          :label="item.label"
          :class="item.mono ? 'font-mono' : undefined"
          :icon-class="modelValue === item.id ? 'text-primary' : (item.iconClass || 'text-muted')"
        />
        <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
          {{ item.count }}
        </span>
      </UButton>

      <p v-if="emptyText" class="py-8 text-center text-xs text-muted">
        {{ emptyText }}
      </p>
    </nav>
  </section>
</template>

<script setup lang="ts" generic="T extends string">
import type { ActivityFilterItem } from '~/utils/activityWorkspaceContext'

/**
 * 활동 화면(장소·메시지·웹·사진) 왼쪽 패널의 필터 목록.
 * 선택 상태 · 개수 표시 · 스크롤 동작을 모든 활동 화면에서 똑같이 맞춘다.
 */
withDefaults(defineProps<{
  modelValue: T
  items: Array<ActivityFilterItem & { id: T }>
  title?: string
  /** 제목 오른쪽 보조 정보 (예: 12개 사이트) */
  meta?: string
  /** 항목이 없을 때 안내 문구 */
  emptyText?: string
  /** 남은 높이를 채우고 목록만 스크롤 */
  scrollable?: boolean
}>(), {
  scrollable: false
})

const emit = defineEmits<{
  'update:modelValue': [id: T]
}>()
</script>
