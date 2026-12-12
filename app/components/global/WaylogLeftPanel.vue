<script setup lang="ts">
const el = ref<HTMLElement | null>(null);
const { leftTarget } = usePanelTargets();

onMounted(() => {
  leftTarget.value = el.value;
});

onBeforeUnmount(() => {
  if (leftTarget.value === el.value) {
    leftTarget.value = null;
  }
});
</script>

<template>
  <div ref="el" class="h-full" />
</template>
