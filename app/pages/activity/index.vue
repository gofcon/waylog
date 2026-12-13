<template>
  <div />
</template>

<script setup lang="ts">
definePageMeta({
  middleware: [
    to => navigateTo({ path: '/activity/location', query: to.query }, { replace: true })
  ]
});
</script>
