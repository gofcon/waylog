import { getDb } from '../../../utils/db'
import { requireModifiableEvent, requireViewableEvent, resolveDataScope } from '../../../utils/dataScope'
import { readBodyWith } from '../../../utils/validation'
import { apiError } from '../../../utils/apiError'
import { NODE_LINKABLE_SOURCES } from '../../../utils/nodeLinks'
import { isVisitSource } from '#shared/utils/eventSources'
import { syncPlaceJournal } from '../../../utils/placeJournalSync'
import { nodeLinkBodySchema } from '#shared/schemas/events'

interface EventRow {
  id: string
  journal_date: string
  source: string
  category: string
  metadata_json?: string | null
}

/**
 * 메시지·카드내역·메모를 방문 노드에 직접 연결하거나 연결 해제
 * - 본인 기록만, 같은 날짜의 볼 수 있는 방문 노드에만 연결
 * - 직접 정한 연결(해제 포함)은 앱의 연결이 덮어쓰지 않음
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) throw apiError(400, 'INVALID_INPUT', '이벤트 ID가 필요합니다.', { field: 'id', message: 'required' })

  const { nodeEventId } = await readBodyWith(event, nodeLinkBodySchema)
  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])
  const item = await requireModifiableEvent<EventRow & { user_id?: string | null }>(db, scope, id)

  if (!(NODE_LINKABLE_SOURCES as readonly string[]).includes(item.source) || ['location', 'browse'].includes(item.category)) {
    throw apiError(400, 'NODE_LINK_INVALID', '메시지·카드내역·메모만 장소에 연결할 수 있습니다.')
  }

  if (nodeEventId) {
    const node = await requireViewableEvent<EventRow>(db, scope, nodeEventId)
    let meta: { activityType?: unknown, pathCount?: unknown } = {}
    try {
      meta = JSON.parse(node.metadata_json || '{}')
    } catch { /* ignore */ }
    const isVisitNode = isVisitSource(node.source) && node.category === 'location' && !meta.activityType && !meta.pathCount
    if (!isVisitNode || node.journal_date !== item.journal_date) {
      throw apiError(400, 'NODE_LINK_INVALID', '같은 날짜의 방문 장소에만 연결할 수 있습니다.')
    }
  }

  await db.run(
    'UPDATE timeline_events SET node_event_id = ?, node_link_source = \'manual\' WHERE id = ?',
    [nodeEventId, id]
  )
  await syncPlaceJournal(db, scope, [item.journal_date], { messageIds: [id] })
  return { success: true, id, nodeEventId }
})
