<template>
  <ActivityWorkspace mode="timeline">
    <AppPanelTeleport to="left">
      <ActivityWorkspaceLeft />
    </AppPanelTeleport>
    <AppPanelTeleport to="right">
      <ActivityWorkspaceRight />
    </AppPanelTeleport>
  </ActivityWorkspace>
</template>

<script setup lang="ts">
definePageMeta({
  panels: {
    left: { open: true, teleport: true, size: 280 },
    right: { open: true, teleport: true, size: 400, minSize: 320, maxSize: 560 }
  }
});
</script>
