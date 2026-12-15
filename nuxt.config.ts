// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  extends: ['github:gofcon/nuxtbase#v1.5.1'],
  modules: ['@nuxt/content', '@nuxt/eslint'],
  ssr: false,
  app: {
    head: {
      title: 'GLog — Local-First Lifelog & Markdown Journal',
      meta: [
        { name: 'description', content: 'Local-first lifelogging, GPS route timeline, and markdown journal' }
      ],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'icon', href: '/favicon-32x32.png', type: 'image/png', sizes: '32x32' },
        { rel: 'icon', href: '/favicon-16x16.png', type: 'image/png', sizes: '16x16' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' }
      ]
    }
  },
  css: [
    'leaflet/dist/leaflet.css',
    '~/assets/css/main.css'
  ],
  routeRules: {
    // nuxtbase 기본 '/' prerender를 비활성화하여 동적 SPA 일기 홈 유지
    '/': { prerender: false }
  },
  compatibilityDate: '2026-09-06',
  nitro: process.env.VERCEL
    ? {
        externals: {
          inline: ['@libsql/kysely-libsql']
        },
        rollupConfig: {
          plugins: [
            {
              name: 'vercel-libsql-http-only',
              async resolveId(id: string, importer?: string) {
                // Exact match only (prevents recursive prefix rewriting of @libsql/client/http)
                if (id === '@libsql/client') {
                  return this.resolve('@libsql/client/http', importer, { skipSelf: true })
                }
                return null
              }
            }
          ]
        }
      }
    : undefined,
  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },
  fonts: {
    families: [
      // Pretendard Variable은 nuxtbase의 npm 패키지(pretendard)에서 직접 제공하므로 외부 폰트 조회 제외
      { name: 'Pretendard Variable', provider: 'none' }
    ]
  },
  i18n: {
    defaultLocale: 'ko',
    locales: [
      { code: 'ko', language: 'ko-KR', name: '한국어', file: 'ko.json' },
      { code: 'en', language: 'en-US', name: 'English', file: 'en.json' }
    ],
    detectBrowserLanguage: {
      fallbackLocale: 'ko'
    }
  },
  image: {
    // 인증 API · blob: · R2 Pre-signed URL을 그대로 전달하는 <NuxtImg provider="none"> 등록
    none: {}
  }
})
