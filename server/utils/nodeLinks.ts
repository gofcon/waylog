import { isVisitSource, MESSAGE_SOURCES, sourceListSql, VISIT_SOURCES } from '#shared/utils/eventSources'
import type { SqlArg, GDiaryDb } from './db'
import { applyViewerAppliedState } from './journalStore'
import { refineTimelineEvents, type RawTimelineRow } from './timelineRefiner'

/** 방문 노드에 연결할 수 있는 기록 출처 (메시지 · 카드내역 · 직접 입력 메모) */
export const NODE_LINKABLE_SOURCES = MESSAGE_SOURCES
const NODE_SOURCES = VISIT_SOURCES

/** 예전에 웹이 이름 · 시간으로 추측해서 붙인 연결은 쓰지 않음 (앱이 정한 것 · 직접 정한 것만) */
export const usedLinkSql = (alias: string) => `COALESCE(${alias}.node_link_source, '') <> 'auto'`

export interface LinkedItemSummary {
  id: string
  source: string
  category: string
  timestamp: string
  title: string
  /** 앞부분만 */
  description?: string | null
  amount?: number | null
  node_link_source?: string | null
}

type LinkTarget = { id: string, source?: string | null, node_event_id?: string | null, merged_node_ids?: string[] }

/**
 * 조회 결과에 노드 연결 정보를 붙임
 * - 방문 노드: linked_items (볼 수 있는 기록만 — 남의 비공유 메모는 보이지 않음)
 * - 메시지·카드내역·메모: node_title (연결된 장소 이름)
 * - scopeSql/scopeArgs: eventScopeCondition('e', scope) — 조회 권한을 같은 조건으로 확인
 */
export async function attachNodeLinks(
  db: Pick<GDiaryDb, 'all'>,
  events: LinkTarget[],
  scopeSql: string,
  scopeArgs: SqlArg[]
): Promise<void> {
  // 화면에 남은 노드 ID + 그 노드에 병합된 원본 노드 ID → 표시할 노드
  const displayNodeOf = buildNodeAliasMap(events.filter(e => isVisitSource(e.source)))
  const nodeIds = [...displayNodeOf.keys()]
  const targetNodeIds = [...new Set(events.map(e => e.node_event_id).filter((v): v is string => !!v))]
  if (nodeIds.length === 0 && targetNodeIds.length === 0) return

  const CHUNK = 200
  const linkedByNode = new Map<string, LinkedItemSummary[]>()
  for (let i = 0; i < nodeIds.length; i += CHUNK) {
    const chunk = nodeIds.slice(i, i + CHUNK)
    const rows = await db.all<LinkedItemSummary & { node_event_id: string }>(
      `SELECT e.id, e.source, e.category, e.timestamp, COALESCE(e.custom_title, e.title) AS title, SUBSTR(e.description, 1, 200) AS description, e.amount, e.node_event_id, e.node_link_source
       FROM timeline_events e
       WHERE e.node_event_id IN (${chunk.map(() => '?').join(', ')})
         AND ${usedLinkSql('e')}
         AND (e.is_hidden IS NULL OR e.is_hidden = 0)
         AND ${scopeSql}
       ORDER BY e.timestamp ASC`,
      [...chunk, ...scopeArgs]
    )
    for (const row of rows) {
      const displayId = displayNodeOf.get(row.node_event_id) || row.node_event_id
      const list = linkedByNode.get(displayId) || []
      const { node_event_id: _omit, ...summary } = row
      list.push(summary)
      linkedByNode.set(displayId, list)
    }
  }

  const titleByNode = new Map<string, string>()
  for (let i = 0; i < targetNodeIds.length; i += CHUNK) {
    const chunk = targetNodeIds.slice(i, i + CHUNK)
    const rows = await db.all<{ id: string, title: string }>(
      `SELECT e.id, COALESCE(e.custom_title, e.title) AS title
       FROM timeline_events e
       WHERE e.id IN (${chunk.map(() => '?').join(', ')}) AND ${scopeSql}`,
      [...chunk, ...scopeArgs]
    )
    for (const row of rows) titleByNode.set(row.id, row.title)
  }

  for (const ev of events as Array<LinkTarget & { linked_items?: LinkedItemSummary[], node_title?: string | null }>) {
    const linked = linkedByNode.get(ev.id)
    if (linked) ev.linked_items = linked.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))
    if (ev.node_event_id) ev.node_title = titleByNode.get(ev.node_event_id) ?? null
  }
}

/**
 * 원본 노드 ID → 화면(장소 목록·일기)에 표시되는 노드 ID
 * - 장소 목록은 인접한 같은 장소 · 중복 노드를 하나로 합치므로, 합쳐진 노드에 연결된 기록은 남은 노드로 모은다
 */
export function buildNodeAliasMap(refinedNodes: Array<{ id: string, merged_node_ids?: string[] }>): Map<string, string> {
  const alias = new Map<string, string>()
  for (const node of refinedNodes) {
    alias.set(node.id, node.id)
    for (const mergedId of node.merged_node_ids || []) {
      if (!alias.has(mergedId)) alias.set(mergedId, node.id)
    }
  }
  return alias
}

/** 하루의 방문 노드와 거기에 연결된 기록 (일기 반영 · 반영 취소용) */
export interface JournalDayNodes {
  /** 원본 노드 ID → 화면에 표시되는 노드 ID */
  alias: Map<string, string>
  /** 표시되는 노드 ID → 합쳐진 것까지 모든 원본 노드 ID */
  members: Map<string, string[]>
  /** 장소의 순번 (활동 화면 · 지도와 같음, 이동은 없음) */
  numbers: Map<string, number>
  /** 연결된 기록 ID → 표시되는 노드 ID */
  itemToNode: Map<string, string>
}

/**
 * @param scopeOf eventScopeCondition 을 테이블 이름으로 만든 조건. 볼 수 있는 기록만 다룸
 * @param applyingIds 지금 반영하려는 기록. 합칠 때 이미 반영한 것처럼 남김
 */
export async function loadJournalDayNodes(
  db: GDiaryDb,
  userId: string,
  date: string,
  scopeOf: { sql: string, args: SqlArg[] },
  applyingIds: Iterable<string> = []
): Promise<JournalDayNodes> {
  const [locationRows, linkedRows] = await Promise.all([
    db.all<RawTimelineRow>(
      `SELECT * FROM timeline_events
       WHERE journal_date = ? AND source IN ${sourceListSql(NODE_SOURCES)}
         AND lat IS NOT NULL AND lng IS NOT NULL AND ${scopeOf.sql}
       ORDER BY timestamp ASC`,
      [date, ...scopeOf.args]
    ),
    db.all<{ id: string, node_event_id: string }>(
      `SELECT id, node_event_id FROM timeline_events
       WHERE journal_date = ? AND node_event_id IS NOT NULL AND ${usedLinkSql('timeline_events')} AND (is_hidden IS NULL OR is_hidden = 0) AND ${scopeOf.sql}
       ORDER BY timestamp ASC`,
      [date, ...scopeOf.args]
    )
  ])
  await applyViewerAppliedState(db, userId, locationRows)
  const applying = new Set(applyingIds)
  for (const row of locationRows) if (applying.has(row.id)) row.is_applied = 1

  const nodes = refineTimelineEvents(locationRows)
  const alias = buildNodeAliasMap(nodes)
  return {
    alias,
    members: new Map(nodes.map(n => [n.id, [n.id, ...(n.merged_node_ids || [])]])),
    numbers: new Map(nodes.filter(n => !n.is_activity && !n.is_path).map((n, i) => [n.id, i + 1])),
    itemToNode: new Map(linkedRows.map(row => [row.id, alias.get(row.node_event_id) || row.node_event_id]))
  }
}

/** 고른 장소에 연결된 기록 ID */
export const linkedItemIds = (day: JournalDayNodes, nodeIds: Set<string>) =>
  [...day.itemToNode].filter(([, nodeId]) => nodeIds.has(nodeId)).map(([itemId]) => itemId)
