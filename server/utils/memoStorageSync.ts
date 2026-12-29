import {
  classifyMemoObjectKey,
  extractMemoSubfolder,
  isOwnedByFolderKind,
  parseMemoJsonl,
  resolveMemoAttachmentKey,
  toKstLocal,
  toStoredMemo,
  type StoredMemo
} from '#shared/utils/storageFolders'
import { parseExpenseFromStoredMemo } from '#shared/utils/memoExpenseParser'
import type { WaylogDb } from './db'
import { tryAutoLinkNodes } from './nodeLinks'
import { getS3ObjectText, inferImageContentTypeFromKey, listS3Objects, type S3ListedObject } from './s3Client'
import { fileFingerprint, getDeletedMemoEventIds, getProcessedFiles, markFilesProcessed, requireUserStorage } from './userStorage'

/** 한 번에 읽는 파일 수 (Vercel 실행 시간). 남으면 다음 동기화 때 이어서 */
const MAX_FILES_PER_RUN = 300
const READ_CONCURRENCY = 6

export interface MemoSyncResult {
  success: true
  folder: string
  changedFiles: number
  remainingFiles: number
  importedCount: number
  expenseCount: number
  othersCount: number
  skippedCount: number
  photoCount: number
  badFiles: string[]
  message: string
}

function memoTitle(memo: StoredMemo): { title: string, description: string } {
  const lines = memo.text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const first = memo.title || lines[0] || (memo.attachments.length ? '첨부 파일' : '메모')
  const title = first.length > 80 ? `${first.slice(0, 77)}...` : first
  const restLines = memo.title ? lines : lines.slice(1)
  const description = restLines.join('\n') || (!memo.title && first.length > 80 ? memo.text : '')
  return { title, description: description.slice(0, 5000) }
}

/**
 * 개인 저장소 메모 폴더(GTrace 메시지 형식)의 건별 json · 하루치 jsonl 을 읽어 메모/지출로 가져온다
 * - 같은 건이 건별 파일과 jsonl 에 모두 있어도 id 가 같아 한 번만 들어감
 * - 첨부 사진은 저장소 사진 참조(s3_ref)로 메모에 붙임
 * - 메모는 본인만 보임 (공유 안 함이 기본)
 */
export async function syncMemosFromStorage(db: WaylogDb, userId: string, options: { all?: boolean } = {}): Promise<MemoSyncResult> {
  const storage = await requireUserStorage(db, userId)
  const memoFolders = storage.folderLists.memos
  const folder = memoFolders.join(', ')

  // 모든 메모 폴더 조회 + 최장 경로 우선으로 다른 카테고리 서브폴더 제외
  const listedEntries = new Map<string, { obj: S3ListedObject, baseFolder: string }>()
  try {
    for (const dir of memoFolders) {
      const res = await listS3Objects(storage.s3, dir, { maxObjects: 10000 })
      for (const obj of res.objects) {
        if (!isOwnedByFolderKind(obj.key, 'memos', storage.folderLists)) continue
        if (classifyMemoObjectKey(obj.key, dir) === null) continue
        listedEntries.set(obj.key, { obj, baseFolder: dir })
      }
    }
  } catch (err: unknown) {
    throw createError({ statusCode: 502, statusMessage: `메모 폴더 목록을 읽지 못했습니다: ${getErrorMessage(err)}` })
  }

  const processed = options.all ? new Map<string, string>() : await getProcessedFiles(db, userId, 'memos')
  const candidates = Array.from(listedEntries.values())
    .filter(({ obj }) => processed.get(obj.key) !== fileFingerprint(obj))
    // 하루치(jsonl)를 먼저 · 오래된 것부터
    .sort((a, b) => a.obj.key.localeCompare(b.obj.key))
  const changed = candidates.slice(0, MAX_FILES_PER_RUN)

  const memos = new Map<string, { memo: StoredMemo, subfolder: string | null, baseFolder: string }>()
  const badFiles: string[] = []
  for (let i = 0; i < changed.length; i += READ_CONCURRENCY) {
    await Promise.all(changed.slice(i, i + READ_CONCURRENCY).map(async ({ obj, baseFolder }) => {
      try {
        const { text } = await getS3ObjectText(storage.s3, obj.key)
        const subfolder = extractMemoSubfolder(obj.key, baseFolder)
        let list: StoredMemo[]
        if (classifyMemoObjectKey(obj.key, baseFolder) === 'daily') {
          list = parseMemoJsonl(text)
        } else {
          const parsed = JSON.parse(text) as unknown
          const rawItems = Array.isArray(parsed) ? parsed : [parsed]
          list = rawItems.map(toStoredMemo).filter((m): m is StoredMemo => m !== null)
        }
        for (const memo of list) memos.set(memo.id, { memo, subfolder, baseFolder })
      } catch (err: unknown) {
        // 합치는 중에 지워진 건별 파일 등은 다음에 jsonl 로 들어옴
        badFiles.push(obj.key)
        console.warn(`[memo storage] ${obj.key} 읽기 실패:`, getErrorMessage(err))
      }
    }))
  }

  let importedCount = 0
  let expenseCount = 0
  let othersCount = 0
  let photoCount = 0
  const dates = new Set<string>()
  const statements: { sql: string, args: (string | number | null)[] }[] = []
  const eventIds = [...memos.keys()].map(id => `memo_${id}`)
  const existing = await getDeletedMemoEventIds(db, userId)
  for (let i = 0; i < eventIds.length; i += 400) {
    const chunk = eventIds.slice(i, i + 400)
    const rows = await db.all<{ id: string }>(
      `SELECT id FROM timeline_events WHERE id IN (${chunk.map(() => '?').join(',')})`,
      chunk
    )
    for (const r of rows) existing.add(r.id)
  }

  for (const { memo, subfolder, baseFolder } of memos.values()) {
    const eventId = `memo_${memo.id}`
    if (existing.has(eventId)) continue
    const timestamp = toKstLocal(memo.sentAt && !Number.isNaN(Date.parse(memo.sentAt)) ? memo.sentAt : memo.receivedAt)
    const journalDate = timestamp.slice(0, 10)
    const effectiveSubfolder = subfolder || (memo.folder ? memo.folder.toLowerCase() : null)
    // 서브폴더별 분류: pay/ 또는 GTrace 사전 금액(amount) → 결제·지출, 그 외 서브폴더(memo/idea/todo/others/커스텀) → source='memo'
    const hasExplicitAmount = typeof memo.amount === 'number' && Number.isFinite(memo.amount) && memo.amount !== 0
    const expense = effectiveSubfolder === 'pay'
      ? parseExpenseFromStoredMemo(memo, { forcePay: true })
      : (effectiveSubfolder === null && !hasExplicitAmount ? parseExpenseFromStoredMemo(memo) : null)
    const isPay = effectiveSubfolder === 'pay' || hasExplicitAmount || Boolean(expense)
    const { title, description } = expense
      ? { title: expense.title, description: expense.description }
      : memoTitle(memo)
    const source = isPay ? 'card' : 'memo'
    const category = isPay
      ? (expense ? expense.category : (memo.category || 'expense'))
      : (effectiveSubfolder || memo.category || 'memo')
    const amount = hasExplicitAmount ? memo.amount! : (expense ? expense.amount : null)
    const lat = memo.location?.latitude ?? null
    const lng = memo.location?.longitude ?? null
    const fileAttachments = memo.attachments
      .filter(a => a.type === 'file')
      .map(a => ({
        key: resolveMemoAttachmentKey(a.key, storage.rootFolder, baseFolder),
        name: (a.key.split('/').pop() || 'file').slice(0, 255),
        size: a.size
      }))
      .filter(a => Boolean(a.key))
    const metadata: Record<string, unknown> = {
      folder: subfolder,
      channel: memo.channel,
      app: memo.app,
      sender: memo.sender,
      source: memo.source,
      receivedAt: memo.receivedAt,
      attachments: fileAttachments
    }
    if (isPay) {
      if (expense) {
        metadata.merchant = expense.merchant
        metadata.payMethod = expense.payMethod
        metadata.isCancel = expense.isCancel
      }
      metadata.rawSms = memo.text.slice(0, 1000)
      expenseCount++
    } else if (subfolder && subfolder !== 'memo') {
      othersCount++
    }
    dates.add(journalDate)
    importedCount++
    statements.push(
      { sql: 'INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, \'\', \'\')', args: [journalDate] },
      {
        sql: `INSERT OR IGNORE INTO timeline_events (
                id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, is_applied, user_id
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        args: [eventId, journalDate, timestamp, source, category, title, description, amount, lat, lng, JSON.stringify(metadata), userId]
      }
    )
    memo.attachments.filter(a => a.type === 'photo').forEach((photo, index) => {
      const resolvedKey = resolveMemoAttachmentKey(photo.key, storage.rootFolder, baseFolder)
      if (!resolvedKey) return
      photoCount++
      statements.push({
        sql: `INSERT OR IGNORE INTO event_photos (
                id, event_id, journal_date, file_path, original_name, mime_type, file_size,
                lat, lng, taken_at, caption, storage_type, external_path, user_id
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 's3_ref', ?, ?)`,
        args: [
          `${eventId}_${index}`.slice(0, 64),
          eventId,
          journalDate,
          resolvedKey,
          (resolvedKey.split('/').pop() || 'photo.jpg').slice(0, 255),
          inferImageContentTypeFromKey(resolvedKey) || 'image/jpeg',
          photo.size,
          lat,
          lng,
          timestamp,
          `s3://${storage.s3.bucket}/${resolvedKey}`,
          userId
        ]
      })
    })
  }

  for (let i = 0; i < statements.length; i += 200) {
    await db.batch(statements.slice(i, i + 200))
  }
  if (dates.size) await tryAutoLinkNodes(db, dates, 'memo')
  await markFilesProcessed(db, userId, 'memos', changed
    .filter(({ obj }) => !badFiles.includes(obj.key))
    .map(({ obj }) => ({ key: obj.key, etag: fileFingerprint(obj), size: obj.size })))

  const remainingFiles = candidates.length - changed.length
  const memoCount = importedCount - expenseCount - othersCount
  const summaryParts = [
    memoCount ? `메모 ${memoCount}건` : '',
    expenseCount ? `지출 ${expenseCount}건` : '',
    othersCount ? `기타 ${othersCount}건` : ''
  ].filter(Boolean)
  return {
    success: true,
    folder,
    changedFiles: changed.length,
    remainingFiles,
    importedCount,
    expenseCount,
    othersCount,
    skippedCount: memos.size - importedCount,
    photoCount,
    badFiles,
    message: changed.length
      ? `메모 폴더(${folder || '/'}) 파일 ${changed.length}개: ${summaryParts.length ? summaryParts.join(' · ') : `새 항목 ${importedCount}건`}`
      + (photoCount ? ` · 사진 ${photoCount}장` : '')
      + (remainingFiles ? ` · 남은 파일 ${remainingFiles}개는 다음에` : '')
      + (badFiles.length ? ` · 읽지 못한 파일 ${badFiles.length}개` : '')
      : `메모 폴더(${folder || '/'})에 새 파일이 없습니다.`
  }
}
