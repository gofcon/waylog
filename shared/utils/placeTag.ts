/**
 * 메시지 속 장소 표시를 본문과 분리
 * - `[장소 이름] 메모 내용` : 맨 앞에 쓰며, 장소 이름에 띄어쓰기 가능 (정확한 이름)
 * - `메모 내용 @장소`      : 메시지 어디에나 쓰며, 장소 이름에 띄어쓰기 없음 (빠른 입력)
 * 장소 이름은 같은 날 방문 노드에 연결할 때 가장 먼저 사용하고, 본문은 메모 제목으로 저장한다.
 */
export interface PlaceTagResult {
  /** 장소 이름 (없으면 null) */
  place: string | null
  /** 장소 표시를 뺀 본문 (본문이 비면 장소 이름) */
  text: string
}

const BRACKET_RE = /^\s*\[([^\]\n]{1,60})\]\s*/
// 앞이 공백·줄 시작일 때만 (이메일 주소 user@example.com 은 제외)
const AT_RE = /(^|\s)@([^\s@[\]]{1,40})/

export function parsePlaceTag(raw?: string | null): PlaceTagResult {
  const source = String(raw || '')

  const bracket = source.match(BRACKET_RE)
  const bracketPlace = bracket?.[1]?.trim()
  if (bracket && bracketPlace) {
    const rest = source.slice(bracket[0].length).trim()
    return { place: bracketPlace, text: rest || bracketPlace }
  }

  const at = source.match(AT_RE)
  // 문장 끝 문장부호는 장소 이름에서 제외 (예: '커피 @스타벅스.')
  const atPlace = at?.[2]?.replace(/[.,!?~…]+$/, '')
  if (at && atPlace) {
    const start = at.index! + at[1]!.length
    const rest = `${source.slice(0, start)}${source.slice(start + 1 + at[2]!.length)}`
      .replace(/[ \t]{2,}/g, ' ')
      .trim()
    return { place: atPlace, text: rest || atPlace }
  }

  return { place: null, text: source.trim() }
}
