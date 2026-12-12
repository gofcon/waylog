<script setup lang="ts">
const { site } = useAppConfig();

useHead({
  htmlAttrs: { lang: site.lang || 'ko' },
  titleTemplate: (title) => (title && title !== site.name ? `${title} | ${site.name}` : site.name),
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    { name: 'theme-color', content: site.themeColor || '#505f6d' }
  ],
  link: [
    { rel: 'icon', type: 'image/png', href: '/favicon.png' },
    { rel: 'shortcut icon', href: '/favicon.ico' }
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
