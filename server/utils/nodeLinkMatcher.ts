/**
 * 메시지 · 카드내역 · 메모를 같은 날의 방문 노드(장소)에 연결하는 규칙 (DB 없이 테스트 가능한 순수 함수)
 *
 * 0순위 (place): 메시지 앞머리 장소 표시(`[장소] 메모`, `메모 @장소`)와 이름이 겹치는 노드
 * 1순위 (name): 본문(제목 + 내용)에 노드의 장소 이름이 들어 있음 → 그중 시간이 가장 가까운 노드
 * 2순위 (time): 기록 시각이 노드의 체류 시간대(시작 ~ 종료, 앞뒤 30분) 안 → 가장 가까운 노드
 * - 같은 날짜(journal_date) · 같은 소유자(user_id)의 노드만 대상 (가족 기록에 내 메시지가 붙지 않도록)
 * - 이동 노드(activityType) · 경로 노드(pathCount)는 제외
 */
import { parsePlaceTag } from '../../shared/utils/placeTag.ts'

export interface NodeCandidate {
  id: string
  journal_date: string
  timestamp: string
  title: string
  custom_title?: string | null
  metadata_json?: string | null
  user_id?: string | null
}

export interface LinkableItem {
  journal_date: string
  timestamp: string
  title?: string | null
  description?: string | null
  user_id?: string | null
  /** 저장 시 분리해 둔 장소 표시 (없으면 제목에서 다시 찾음) */
  placeHint?: string | null
}

export interface NodeLinkMatch {
  nodeId: string
  reason: 'place' | 'name' | 'time'
}

export const NODE_LINK_TIME_WINDOW_MIN = 30
const MIN_NAME_LENGTH = 2
// 역지오코딩 장소명 뒤에 붙는 일반 접미어 (예: '새솔동 일대')
const GENERIC_SUFFIXES = ['일대', '부근', '근처']

function parseMs(ts?: string | null): number {
  if (!ts) return NaN
  return Date.parse(ts.includes('T') ? ts : ts.replace(' ', 'T'))
}

function parseMeta(raw?: string | null): { activityType?: unknown, pathCount?: unknown, endTime?: string, durationMinutes?: number } {
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

/** 비교용 정규화: 공백 제거 · 소문자 */
export function normalizeForMatch(text?: string | null): string {
  return String(text || '').toLowerCase().replace(/\s+/g, '')
}

/** 노드의 장소 이름 후보 (표시명 · 원래 이름, 일반 접미어 제거) */
export function nodeNameKeys(node: Pick<NodeCandidate, 'title' | 'custom_title'>): string[] {
  const keys = new Set<string>()
  for (const raw of [node.custom_title, node.title]) {
    let name = String(raw || '').trim()
    for (const suffix of GENERIC_SUFFIXES) {
      if (name.endsWith(suffix)) name = name.slice(0, -suffix.length).trim()
    }
    const key = normalizeForMatch(name)
    if (key.length >= MIN_NAME_LENGTH) keys.add(key)
  }
  return [...keys]
}

function isVisitNode(node: NodeCandidate): boolean {
  const meta = parseMeta(node.metadata_json)
  return !meta.activityType && !meta.pathCount
}

/** 노드별 체류 구간 [시작, 종료] — 종료는 endTime → durationMinutes → 다음 노드 시작 순 */
function stayWindows(nodes: NodeCandidate[]): Map<string, { start: number, end: number }> {
  const sorted = [...nodes].sort((a, b) => parseMs(a.timestamp) - parseMs(b.timestamp))
  const windows = new Map<string, { start: number, end: number }>()
  for (let i = 0; i < sorted.length; i++) {
    const node = sorted[i]!
    const start = parseMs(node.timestamp)
    if (!Number.isFinite(start)) continue
    const meta = parseMeta(node.metadata_json)
    let end = parseMs(meta.endTime)
    if (!Number.isFinite(end) && typeof meta.durationMinutes === 'number') end = start + meta.durationMinutes * 60000
    if (!Number.isFinite(end)) {
      const next = sorted[i + 1]
      end = next ? parseMs(next.timestamp) : start
    }
    windows.set(node.id, { start, end: Math.max(start, Number.isFinite(end) ? end : start) })
  }
  return windows
}

function distanceToWindow(ms: number, w: { start: number, end: number }): number {
  if (ms >= w.start && ms <= w.end) return 0
  return Math.min(Math.abs(ms - w.start), Math.abs(ms - w.end))
}

export function matchItemToNode(nodes: NodeCandidate[], item: LinkableItem): NodeLinkMatch | null {
  const owner = item.user_id || null
  const pool = nodes.filter(n =>
    n.journal_date === item.journal_date
    && (n.user_id || null) === owner
    && isVisitNode(n)
  )
  if (pool.length === 0) return null

  const itemMs = parseMs(item.timestamp)
  const windows = stayWindows(pool)
  const timeDistance = (node: NodeCandidate) => {
    const w = windows.get(node.id)
    return w && Number.isFinite(itemMs) ? distanceToWindow(itemMs, w) : Number.POSITIVE_INFINITY
  }

  const nearest = (list: NodeCandidate[]) => list.reduce((a, b) => (timeDistance(b) < timeDistance(a) ? b : a))

  // 0. 장소 표시 ([장소] / @장소) — 노드 이름과 서로 포함 관계면 연결
  const hint = normalizeForMatch(item.placeHint || parsePlaceTag(item.title).place)
  if (hint.length >= MIN_NAME_LENGTH) {
    const tagged = pool.filter(node => nodeNameKeys(node).some(key => key.includes(hint) || hint.includes(key)))
    if (tagged.length > 0) return { nodeId: nearest(tagged).id, reason: 'place' }
  }

  // 1. 장소 이름 포함
  const text = normalizeForMatch(`${item.title || ''} ${item.description || ''}`)
  if (text) {
    const named = pool.filter(node => nodeNameKeys(node).some(key => text.includes(key)))
    if (named.length > 0) {
      return { nodeId: nearest(named).id, reason: 'name' }
    }
  }

  // 2. 체류 시간대 (앞뒤 30분)
  if (!Number.isFinite(itemMs)) return null
  const limit = NODE_LINK_TIME_WINDOW_MIN * 60000
  let best: { node: NodeCandidate, dist: number } | null = null
  for (const node of pool) {
    const dist = timeDistance(node)
    if (dist > limit) continue
    if (!best || dist < best.dist) best = { node, dist }
  }
  return best ? { nodeId: best.node.id, reason: 'time' } : null
}
