import { PUBLIC_API_ROUTES } from '../shared/utils/publicApiRoutes'

export default defineAppConfig({
  ui: {
    // colors: {
    //   primary: 'teal',
    //   gof: 'gof',
    //   neutral: 'slate'
    // },
    colors: {
      primary: 'green',
      secondary: 'blue',
      success: 'green',
      info: 'blue',
      warning: 'amber', // 이후 amber-* 대신 warning-* 사용
      error: 'rose', // 이후 rose-* 대신 error-* 사용 (red 유지 원하면 'red')
      gof: 'gof',
      neutral: 'zinc'
    }
  },

  site: {
    name: 'GLog',
    logo: '/images/waylog-logo.png',
    description: 'Local-First Lifelog & Markdown Journal',
    ogImage: '/android-chrome-512x512.png',
    lang: 'ko',
    themeColor: '#505f6d',
    // 홈 화면 설치 (nuxtbase site.manifest)
    manifest: {
      shortName: 'GLog',
      // 휴대폰 공유 목록에 GLog 추가 → /share?title=&text=&url= (nuxtbase v1.6.1+)
      shareTarget: {
        action: '/share',
        method: 'GET',
        params: { title: 'title', text: 'text', url: 'url' }
      }
    }
  },

  header: {
    fullWidth: true
  },

  auth: {
    loginPath: '/login',
    home: '/',
    // layer 기본값 ['google'] 에 이어 붙음 → Google + 이메일
    providers: ['email'],
    // /api/** 는 로그인 필수, 세션 없는 웹훅만 예외
    protectApi: true,
    publicApiRoutes: PUBLIC_API_ROUTES,
    organization: {
      enabled: true,
      limit: 3,
      autoPersonalOrg: true,
      personalOrgName: '{name}의 공간'
    }
  },

  sidebar: {
    iconOnlyBelow: 140,
    search: true
  },

  panels: {
    left: {
      enabled: true,
      sizeUnit: 'px' as 'px' | '%',
      defaultSize: 400,
      minSize: 48,
      maxSize: 600
    },
    right: {
      enabled: true,
      sizeUnit: 'px' as 'px' | '%',
      defaultSize: 320,
      minSize: 48,
      maxSize: 600
    },
    bottom: {
      enabled: false,
      sizeUnit: 'px' as 'px' | '%',
      defaultSize: 240,
      minSize: 20,
      maxSize: 600
    }
  },

  footer: {
    copyright: 'GLog · GOF'
  }
})
