<template>
  <ActivityWorkspace mode="messages" />
</template>

<script setup lang="ts">
definePageMeta({
  panels: {
    left: { open: true, teleport: true, size: 280 },
    right: false
  }
});
</script>
