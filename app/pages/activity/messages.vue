<template>
  <ActivityWorkspace mode="messages">
    <AppPanelTeleport to="left">
      <ActivityWorkspaceLeft />
    </AppPanelTeleport>
  </ActivityWorkspace>
</template>

<script setup lang="ts">
definePageMeta({
  auth: true,
  panels: {
    left: { open: true, teleport: true, size: 280, minSize: 220, maxSize: 380 },
    right: false
  }
})
</script>
