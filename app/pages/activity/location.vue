<template>
  <ActivityWorkspace mode="timeline">
    <AppPanelTeleport to="left">
      <ActivityWorkspaceLeft />
    </AppPanelTeleport>
  </ActivityWorkspace>
</template>

<script setup lang="ts">
definePageMeta({
  auth: true,
  panels: {
    left: { open: true, teleport: true, size: 380, minSize: 300, maxSize: 520 },
    right: false
  }
})
</script>
