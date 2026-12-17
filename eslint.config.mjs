// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  {
    ignores: [
      'docs/archive/**',
      'src-tauri/**',
      'oci-relay/**'
    ]
  },
  {
    rules: {
      // 속성 3개까지는 한 줄 허용 (예: <div id="..." class="...">), 4개부터 속성마다 한 줄
      'vue/max-attributes-per-line': ['warn', { singleline: 3, multiline: 1 }],
      // 앱 main.css에 정의된 커스텀 클래스만 예외 허용 (오타·미존재 클래스는 error 유지)
      'better-tailwindcss/no-unknown-classes': ['error', { ignore: ['custom-scrollbar', 'doc-markdown', 'text-primary-strong'] }]
    }
  },
  {
    // 페이지/레이아웃은 라우트 파일이라 한 단어 이름 허용 (index.vue, calendar.vue 등)
    files: ['app/pages/**/*.vue', 'app/layouts/**/*.vue'],
    rules: {
      'vue/multi-word-component-names': 'off'
    }
  }
)
