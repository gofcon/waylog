<template>
  <ActivityWorkspace mode="messages">
    <AppPanelTeleport to="left">
      <ActivityWorkspaceLeft />
    </AppPanelTeleport>
  </ActivityWorkspace>
</template>

<script setup lang="ts">
definePageMeta({
  panels: {
    left: { open: true, teleport: true, size: 280 },
    right: false
  }
});
</script>
