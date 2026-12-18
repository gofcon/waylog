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
    home: '/'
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
