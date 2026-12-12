export default defineAppConfig({
  ui: {
    colors: {
      primary: 'teal',
      gof: 'gof',
      neutral: 'slate'
    }
  },

  site: {
    name: 'Waylog',
    logo: '/images/waylog-logo.png',
    description: 'Local-First Lifelog & Markdown Journal',
    ogImage: '/android-chrome-512x512.png',
    lang: 'ko',
    themeColor: '#505f6d'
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
      defaultSize: 230,
      minSize: 48,
      maxSize: 340
    },
    right: {
      enabled: false,
      sizeUnit: 'px' as 'px' | '%',
      defaultSize: 300,
      minSize: 20,
      maxSize: 480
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
    copyright: 'Waylog · GOF'
  }
})
