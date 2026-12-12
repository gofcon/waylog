<script setup lang="ts">
const { site } = useAppConfig();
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

useHead({
  htmlAttrs: { lang: site.lang || 'ko' },
  titleTemplate: (title) => (title && title !== site.name ? `${title} | ${site.name}` : site.name),
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    { name: 'theme-color', content: site.themeColor || '#505f6d' }
  ],
  link: [
    { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
    { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
    { rel: 'icon', href: '/favicon-32x32.png', type: 'image/png', sizes: '32x32' },
    { rel: 'icon', href: '/favicon-16x16.png', type: 'image/png', sizes: '16x16' },
    { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
    { rel: 'manifest', href: '/site.webmanifest' }
  ]
});
</script>

<template>
  <UApp>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <AppConfirmModal />
  </UApp>
</template>
