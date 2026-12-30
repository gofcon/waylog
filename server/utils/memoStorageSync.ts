import {
  classifyMemoObjectKey,
  extractMemoSubfolder,
  isOwnedByFolderKind,
  parseMemoJsonl,
  resolveMemoAttachmentKey,
  toStoredMemo,
  type StoredMemo
} from '#shared/utils/storageFolders'
import { toKstIso } from '#shared/utils/date'
import { resolveAppMessageSource } from '#shared/utils/eventSources'
import { MEMO_EXPENSE_CATEGORIES, parseExpenseFromStoredMemo } from '#shared/utils/memoExpenseParser'
import type { SqlArg, WaylogDb } from './db'
import { writeJournalFilesInBackground } from './journalStorage'
import { updateJournalContent } from './journalStore'
import { renameEventLine } from './journalSync'
import { insertPhotoStatement } from './photoStorage'
import { getS3ObjectText, inferImageContentTypeFromKey, listS3Objects, type S3ListedObject } from './s3Client'
import { relinkTraceDates } from './traceSync'
import { fileFingerprint, getDeletedEventIds, getProcessedFiles, markFilesProcessed, requireUserStorage } from './userStorage'

/** 한 번에 읽는 파일 수 (Vercel 실행 시간). 남으면 다음 동기화 때 이어서 */
const MAX_FILES_PER_RUN = 300
const READ_CONCURRENCY = 6
/** 가져오는 규칙이 바뀌면 올림. 이미 읽은 파일도 한 번 더 읽어 새 규칙으로 맞춤 */
const IMPORT_VERSION = 'v2'

const processedMark = (obj: S3ListedObject) => `${IMPORT_VERSION}:${fileFingerprint(obj)}`

export interface MemoSyncResult {
  success: true
  folder: string
  changedFiles: number
  remainingFiles: number
  importedCount: number
  updatedCount: number
  expenseCount: number
  othersCount: number
  skippedCount: number
  photoCount: number
  badFiles: string[]
  message: string
}

/** 화면에 보일 제목 · 내용. 앱이 정한 그대로이고, 제목이 없는 메시지만 첫 줄을 제목으로 */
function memoTitle(memo: StoredMemo): { title: string, description: string } {
  if (memo.title) return { title: memo.title, description: memo.text.trim() }
  const lines = memo.text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const first = lines[0] || (memo.attachments.length ? '첨부 파일' : '메모')
  const title = first.length > 80 ? `${first.slice(0, 77)}...` : first
  return { title, description: lines.slice(1).join('\n') || (first.length > 80 ? memo.text : '') }
}

interface ExistingMemo {
  id: string
  journal_date: string
  timestamp: string
  title: string
  custom_title: string | null
  description: string
  category: string
  amount: number
}

/**
 * 개인 저장소 메모 폴더(GTrace 메시지 형식)의 건별 json · 하루치 jsonl 을 읽어 메모/지출로 가져온다
 * - 같은 건이 건별 파일과 jsonl 에 모두 있어도 id 가 같아 한 번만 들어감
 * - 첨부 사진은 저장소 사진 참조(s3_ref)로 메모에 붙임
 * - 이미 가져온 메시지는 제목 · 내용 · 분류 · 금액을 앱의 지금 값으로 맞춤 (표시명 · 공유 · 장소 연결은 그대로)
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
    .filter(({ obj }) => processed.get(obj.key) !== processedMark(obj))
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
  const statements: { sql: string, args: SqlArg[] }[] = []
  const eventIds = [...memos.keys()].map(id => `memo_${id}`)
  const deleted = await getDeletedEventIds(db, userId)
  const existing = new Map<string, ExistingMemo>()
  const changedMemos: { before: ExistingMemo, title: string }[] = []
  for (let i = 0; i < eventIds.length; i += 400) {
    const chunk = eventIds.slice(i, i + 400)
    const rows = await db.all<ExistingMemo>(
      `SELECT id, journal_date, timestamp, title, custom_title, description, category, amount FROM timeline_events
       WHERE user_id = ? AND id IN (${chunk.map(() => '?').join(',')})`,
      [userId, ...chunk]
    )
    for (const r of rows) existing.set(r.id, r)
  }

  for (const { memo, subfolder, baseFolder } of memos.values()) {
    const eventId = `memo_${memo.id}`
    if (deleted.has(eventId)) continue
    const timestamp = toKstIso(Date.parse(memo.sentAt || '') || Date.parse(memo.receivedAt))
    const journalDate = timestamp.slice(0, 10)
    const effectiveSubfolder = subfolder || (memo.folder ? memo.folder.toLowerCase() : null)
    // 출처는 앱이 정한 값 그대로. 지출은 pay/ 폴더이거나 금액이 있는 것, 분류는 그 외 서브폴더 이름
    const hasExplicitAmount = typeof memo.amount === 'number' && Number.isFinite(memo.amount) && memo.amount !== 0
    const expense = effectiveSubfolder === 'pay'
      ? parseExpenseFromStoredMemo(memo, { forcePay: true })
      : (effectiveSubfolder === null && !hasExplicitAmount ? parseExpenseFromStoredMemo(memo) : null)
    const isPay = effectiveSubfolder === 'pay' || hasExplicitAmount || Boolean(expense)
    const { title, description } = memoTitle(memo)
    const source = resolveAppMessageSource(memo.source, memo.channel)
    const category = isPay
      ? (memo.category && MEMO_EXPENSE_CATEGORIES.includes(memo.category) ? memo.category : expense?.category || 'expense')
      : (effectiveSubfolder || memo.category || 'memo')
    // 원 단위 정수. 취소는 음수, 없으면 0. 앱이 정했으면 그 값
    const amount = memo.amount !== null && memo.amount !== undefined
      ? Math.round(memo.amount)
      : (expense ? (expense.isCancel ? -expense.amount : expense.amount) : 0)
    const before = existing.get(eventId)
    if (before) {
      if (before.title === title && before.description === description && before.category === category && before.amount === amount) continue
      statements.push({
        sql: 'UPDATE timeline_events SET title = ?, description = ?, category = ?, amount = ? WHERE id = ? AND user_id = ?',
        args: [title, description, category, amount, eventId, userId]
      })
      changedMemos.push({ before, title })
      continue
    }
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
    statements.push({
      sql: `INSERT OR IGNORE INTO timeline_events (
                id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [eventId, journalDate, timestamp, source, category, title, description, amount, lat, lng, JSON.stringify(metadata), userId]
    })
    memo.attachments.filter(a => a.type === 'photo').forEach((photo, index) => {
      const resolvedKey = resolveMemoAttachmentKey(photo.key, storage.rootFolder, baseFolder)
      if (!resolvedKey) return
      photoCount++
      statements.push(insertPhotoStatement({
        id: `${eventId}_${index}`.slice(0, 64),
        userId,
        eventId,
        journalDate,
        filePath: resolvedKey,
        originalName: (resolvedKey.split('/').pop() || 'photo.jpg').slice(0, 255),
        mimeType: inferImageContentTypeFromKey(resolvedKey) || 'image/jpeg',
        fileSize: photo.size,
        lat,
        lng,
        takenAt: timestamp,
        storageType: 's3_ref',
        externalPath: `s3://${storage.s3.bucket}/${resolvedKey}`
      }))
    })
  }

  for (let i = 0; i < statements.length; i += 200) {
    await db.batch(statements.slice(i, i + 200))
  }
  // 제목이 바뀐 메시지는 일기의 그 줄도 맞춤
  const journalDates = new Set<string>()
  for (const { before, title } of changedMemos) {
    if (before.custom_title || before.title === title) continue
    if (await updateJournalContent(db, userId, before.journal_date, content => renameEventLine(content, before, { ...before, title }))) {
      journalDates.add(before.journal_date)
    }
  }
  await writeJournalFilesInBackground(db, userId, [...journalDates])
  if (dates.size) await relinkTraceDates(db, userId, dates)
  await markFilesProcessed(db, userId, 'memos', changed
    .filter(({ obj }) => !badFiles.includes(obj.key))
    .map(({ obj }) => ({ key: obj.key, etag: processedMark(obj), size: obj.size })))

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
    updatedCount: changedMemos.length,
    expenseCount,
    othersCount,
    skippedCount: memos.size - importedCount - changedMemos.length,
    photoCount,
    badFiles,
    message: changed.length
      ? `메모 폴더(${folder || '/'}) 파일 ${changed.length}개: ${summaryParts.length ? summaryParts.join(' · ') : `새 항목 ${importedCount}건`}`
      + (changedMemos.length ? ` · 내용 맞춤 ${changedMemos.length}건` : '')
      + (photoCount ? ` · 사진 ${photoCount}장` : '')
      + (remainingFiles ? ` · 남은 파일 ${remainingFiles}개는 다음에` : '')
      + (badFiles.length ? ` · 읽지 못한 파일 ${badFiles.length}개` : '')
      : `메모 폴더(${folder || '/'})에 새 파일이 없습니다.`
  }
}
