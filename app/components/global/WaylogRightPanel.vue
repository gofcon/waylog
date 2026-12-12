<script setup lang="ts">
const el = ref<HTMLElement | null>(null);
const { rightTarget } = usePanelTargets();

onMounted(() => {
  rightTarget.value = el.value;
});

onBeforeUnmount(() => {
  if (rightTarget.value === el.value) {
    rightTarget.value = null;
  }
});
</script>

<template>
  <div ref="el" class="min-h-full" />
</template>
