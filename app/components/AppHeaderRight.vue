<script setup lang="ts">
const route = useRoute()
const isHereActive = computed(() => route.path === '/here')
</script>

<template>
  <div class="inline-flex items-center gap-1.5 xl:shrink-0 xl:whitespace-nowrap">
    <UTooltip :text="$t('here.quickButtonTooltip')">
      <UButton
        to="/here"
        color="neutral"
        variant="ghost"
        size="xs"
        icon="i-lucide-locate-fixed"
        class="h-[30px] px-2 rounded-lg border text-white hover:text-white transition-colors cursor-pointer"
        :class="isHereActive
          ? 'bg-white/25 border-white/40 font-semibold'
          : 'bg-white/10 border-white/20 hover:bg-white/15 active:bg-white/15'"
        :ui="{ leadingIcon: 'size-3.5 text-white' }"
        :aria-label="$t('menu.here')"
      >
        <span class="hidden lg:inline text-xs">{{ $t('menu.here') }}</span>
      </UButton>
    </UTooltip>
    <HeaderDateControl />
  </div>
</template>
