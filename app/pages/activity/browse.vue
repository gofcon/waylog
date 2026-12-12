<template>
  <ActivityWorkspace mode="browse" />
</template>

<script setup lang="ts">
definePageMeta({
  panels: {
    left: { open: true, component: 'WaylogLeftPanel' },
    right: false
  }
});
</script>
