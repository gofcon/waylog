// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  ssr: false,
  compatibilityDate: '2026-09-06',
  modules: ['@nuxt/ui', '@nuxt/content'],
  css: [
    'leaflet/dist/leaflet.css',
    '~/assets/css/main.css'
  ],
  app: {
    head: {
      title: 'Waylog — Local-First Lifelog & Markdown Journal',
      meta: [
        { name: 'description', content: 'Local-first lifelogging, GPS route timeline, and markdown journal' }
      ],
      link: [
        { rel: 'icon', type: 'image/png', href: '/favicon.png' },
        { rel: 'shortcut icon', href: '/favicon.ico' }
      ]
    }
  }
})
