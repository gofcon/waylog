<template>
  <ActivityWorkspace mode="timeline" />
</template>

<script setup lang="ts">
definePageMeta({
  panels: {
    left: { open: true, component: 'WaylogLeftPanel' },
    right: false
  }
});

const route = useRoute();

// 기존 ?tab=messages / ?tab=browse 북마크·링크 호환 리다이렉트
if (route.query.tab === 'messages') {
  await navigateTo({ path: '/activity/messages', query: { ...route.query, tab: undefined } }, { replace: true });
} else if (route.query.tab === 'browse') {
  await navigateTo({ path: '/activity/browse', query: { ...route.query, tab: undefined } }, { replace: true });
}
</script>
