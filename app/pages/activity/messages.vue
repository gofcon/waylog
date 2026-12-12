<template>
  <ActivityWorkspace mode="messages" />
</template>

<script setup lang="ts">
definePageMeta({
  panels: {
    left: { open: true, component: 'WaylogLeftPanel' },
    right: false
  }
});
</script>
