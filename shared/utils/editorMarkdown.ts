/**
 * 일기 편집기(Nuxt UI UEditor · TipTap)와 저장 형식(마크다운) 사이 변환. 순수 함수만 (tests/ 에서 바로 불러 씀)
 * - 편집기는 `[09:15]` 를 `\[09:15\]`, `<` 를 `&lt;` 처럼 이스케이프해 내보낸다.
 *   저장소의 md 파일을 읽기 쉽게 두고, 활동 반영 줄(journalSync)을 다시 찾을 수 있도록 꼭 필요하지 않은 이스케이프를 푼다.
 */

const FENCE_RE = /^\s*(```|~~~)/
const INLINE_CODE_RE = /(`+[^`]*`+)/

/** 코드 블록 · 인라인 코드를 뺀 글자에만 적용 */
function mapText(markdown: string, transform: (text: string) => string): string {
  let fence = ''
  return markdown.split('\n').map((line) => {
    const marker = line.match(FENCE_RE)?.[1]
    if (marker) {
      if (!fence) fence = marker
      else if (fence === marker) fence = ''
      return line
    }
    if (fence) return line
    return line.split(INLINE_CODE_RE).map((part, i) => i % 2 ? part : transform(part)).join('')
  }).join('\n')
}

/** 저장된 마크다운 → 편집기. HTML 태그 · 주석(`<!-- id:... -->`)은 편집기가 버리므로 글자로 보이게 넣는다 */
export function toEditorMarkdown(markdown: string): string {
  return mapText((markdown || '').replace(/\r\n?/g, '\n'), text =>
    text.replace(/<(?=[!/?a-z])(?!(?:https?:\/\/|mailto:)[^\s>]*>)/gi, '&lt;'))
}

/** 편집기 → 저장할 마크다운 */
export function fromEditorMarkdown(markdown: string): string {
  const tidied = mapText(markdown || '', (text) => {
    let out = text
      .replace(/^(?:&nbsp;|\u00A0)$/, '')
      // 링크 `[글자](주소)` · 참조 `[글자]: 주소` 로 바뀌지 않는 대괄호만
      .replace(/\\\[([^[\]\\]*)\\\](?![(:[])/g, (all, inner: string) => /^[ x]?$/i.test(inner) ? all : `[${inner}]`)
      .replace(/([\p{L}\p{N}])\\_(?=[\p{L}\p{N}])/gu, '$1_')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;(?!#?\w+;)/g, '&')
    if (out.match(/~/g)?.length === 1) out = out.replace('\\~', '~')
    return out
  })
  return tidied.replace(/\n{3,}/g, '\n\n').trim()
}
