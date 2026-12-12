<script setup lang="ts">
// nuxtbase v1.1.0 화면 골격: header / main(layout + page) / footer
useSiteHead();

const route = useRoute();
const { setDate } = useSelectedDate();

watch(
  () => route.query.date,
  (qDate) => {
    if (typeof qDate === 'string' && qDate) {
      setDate(qDate);
    }
  },
  { immediate: true }
);
</script>

<template>
  <UApp>
    <div class="flex min-h-dvh flex-col has-data-app-fixed:h-dvh has-data-app-fixed:overflow-hidden">
      <AppHeader v-if="route.meta.header !== false" class="shrink-0" />

      <!-- min-h-0 (느낌표 없이): tailwind-variants가 UMain 기본 min-h-[calc(100vh-header)]를 완전히 제거함 -->
      <UMain class="flex min-h-0 flex-1 flex-col overflow-hidden">
        <NuxtLayout>
          <NuxtPage />
        </NuxtLayout>
      </UMain>

      <AppFooter v-if="route.meta.footer !== false" class="shrink-0" />
    </div>

    <AppConfirmModal />
  </UApp>
</template>
