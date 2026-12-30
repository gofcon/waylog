import {
  parseGoogleTimelineSegments,
  summarizeTimelineEntries
} from '#shared/utils/timelineParser.mjs'
import { getTodayKst, isValidDateStr } from '#shared/utils/date'
import { isOwnedByFolderKind } from '#shared/utils/storageFolders'
import { getDb } from './db'
import { getKakaoApiKey } from './geocoding'
import { getS3ObjectText, listS3Objects, type S3ListedObject } from './s3Client'
import { ingestTimelineEntries } from './timelineIngest'
import { fileFingerprint, getProcessedFiles, markFilesProcessed, requireUserStorage } from './userStorage'

function subtractDays(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`)
  if (!Number.isFinite(ms)) return dateStr
  return new Date(ms - days * 86400 * 1000).toISOString().slice(0, 10)
}

export type TimelineStorageParams = Partial<Record<
  'all' | 'date' | 'fromDate' | 'toDate' | 'days' | 'offset' | 'limit' | 'skipGeocode',
  unknown
>>

const MAX_TIMELINE_FILES = 50

/**
 * 개인 저장소의 타임라인 폴더에 있는 Google Timeline JSON 을 모두 읽어 지정 기간의 방문/이동을 가져온다
 * - 지난번 이후 바뀐 파일만 읽음 (all 이면 전부). 끝까지 처리한 뒤에만 '가져옴'으로 기록
 * - 동기화 버튼과 웹훅 공용. 많으면 offset/limit 으로 나눠 부름
 */
export async function syncTimelineFromStorage(
  actor: { userId: string | null, userEmail?: string | null },
  body: TimelineStorageParams,
  query: TimelineStorageParams = {}
) {
  const db = await getDb()
  const storage = await requireUserStorage(db, actor.userId)
  const userId = actor.userId!
  const timelineFolders = storage.folderLists.timeline
  const folder = timelineFolders.join(', ')

  // 1. 모든 timeline 폴더의 JSON 파일 중 바뀐 것 (중첩된 다른 카테고리 서브폴더는 최장 경로 우선으로 제외)
  const listedMap = new Map<string, S3ListedObject>()
  try {
    for (const dir of timelineFolders) {
      const res = await listS3Objects(storage.s3, dir, { maxObjects: 5000 })
      for (const obj of res.objects) {
        if (/\.json$/i.test(obj.key) && isOwnedByFolderKind(obj.key, 'timeline', storage.folderLists)) {
          listedMap.set(obj.key, obj)
        }
      }
    }
  } catch (err: unknown) {
    throw createError({ statusCode: 502, statusMessage: `타임라인 폴더 목록을 읽지 못했습니다: ${getErrorMessage(err)}` })
  }
  const jsonFiles = Array.from(listedMap.values()).sort((a, b) => a.key.localeCompare(b.key))
  const force = body.all === true || body.all === 'true' || query.all === 'true'
  const processed = force ? new Map<string, string>() : await getProcessedFiles(db, userId, 'timeline')
  const changed = jsonFiles.filter(o => processed.get(o.key) !== fileFingerprint(o)).slice(0, MAX_TIMELINE_FILES)

  const base = {
    success: true,
    folder,
    totalFiles: jsonFiles.length,
    changedFiles: changed.length
  }
  if (!changed.length) {
    return {
      ...base,
      totalInFile: 0,
      totalMatched: 0,
      processedCount: 0,
      importedCount: 0,
      skippedCount: 0,
      offset: 0,
      nextOffset: 0,
      hasMore: false,
      minDate: '',
      maxDate: '',
      message: !timelineFolders.length
        ? '타임라인 폴더를 지정하지 않았습니다. 설정 > 개인 저장소 > 폴더 역할 매핑에서 지정해 주세요.'
        : jsonFiles.length
          ? `타임라인 폴더(${folder || '/'})에 바뀐 파일이 없습니다. (파일 ${jsonFiles.length}개)`
          : `타임라인 폴더(${folder})에 JSON 파일이 없습니다.`
    }
  }

  // 2. 바뀐 파일을 읽어 항목을 모음 (깨진 파일은 건너뛰고 알림)
  const allEntries: ReturnType<typeof parseGoogleTimelineSegments> = []
  const badFiles: string[] = []
  for (const file of changed) {
    try {
      const obj = await getS3ObjectText(storage.s3, file.key)
      allEntries.push(...parseGoogleTimelineSegments(JSON.parse(obj.text)))
    } catch (err: unknown) {
      badFiles.push(file.key)
      console.warn(`[timeline storage] ${file.key} 읽기 실패:`, getErrorMessage(err))
    }
  }
  const fileSummary = summarizeTimelineEntries(allEntries)

  // 3. 날짜 필터링 (date | fromDate/toDate | days | 전체)
  const targetDate = String(body.date || query.date || '').trim()
  let fromDate = String(body.fromDate || query.fromDate || '').trim()
  let toDate = String(body.toDate || query.toDate || '').trim()
  const rawDays = body.days ?? query.days
  const days = rawDays !== undefined && rawDays !== null && rawDays !== '' && rawDays !== 'all'
    ? Number(rawDays)
    : null

  if (targetDate && !isValidDateStr(targetDate)) {
    throw createError({ statusCode: 400, statusMessage: 'date 형식이 올바르지 않습니다. (YYYY-MM-DD)' })
  }
  if (fromDate && !isValidDateStr(fromDate)) {
    throw createError({ statusCode: 400, statusMessage: 'fromDate 형식이 올바르지 않습니다. (YYYY-MM-DD)' })
  }
  if (toDate && !isValidDateStr(toDate)) {
    throw createError({ statusCode: 400, statusMessage: 'toDate 형식이 올바르지 않습니다. (YYYY-MM-DD)' })
  }

  if (!targetDate && !fromDate && !toDate && days !== null && Number.isFinite(days) && days > 0) {
    const anchor = fileSummary.maxDate || getTodayKst()
    toDate = anchor
    fromDate = subtractDays(anchor, Math.max(0, Math.round(days) - 1))
  }

  const matchedEntries = allEntries.filter((e) => {
    if (targetDate) return e.journalDate === targetDate
    if (fromDate && e.journalDate < fromDate) return false
    if (toDate && e.journalDate > toDate) return false
    return true
  })

  // 4. 청크 분할 처리 (대량 동기화 시 서버리스 타임아웃 방지)
  const offset = Math.max(0, Math.floor(Number(body.offset ?? query.offset ?? 0) || 0))
  const requestedLimit = Number(body.limit ?? query.limit ?? 100)
  const limit = Math.max(10, Math.min(200, Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.floor(requestedLimit) : 100))

  const slice = matchedEntries.slice(offset, offset + limit)
  const nextOffset = offset + slice.length
  const hasMore = nextOffset < matchedEntries.length

  const skipGeocode = Boolean(body.skipGeocode ?? (query.skipGeocode === 'true'))
  const kakaoApiKey = skipGeocode ? undefined : await getKakaoApiKey()

  const { importedCount, skippedCount } = await ingestTimelineEntries(db, slice, {
    kakaoApiKey,
    sessionUserId: actor.userId,
    skipGeocode
  })

  // 끝까지 처리했으면 읽은 파일을 '가져옴'으로 (깨진 파일은 다음에 다시)
  // 특정 날짜(date / fromDate / toDate)만 부분 조회한 경우에는 파일 전체 완료로 덮어쓰지 않음
  const isExplicitDateSlice = Boolean(targetDate || body.fromDate || query.fromDate || body.toDate || query.toDate)
  if (!hasMore && !isExplicitDateSlice) {
    await markFilesProcessed(db, userId, 'timeline', changed
      .filter(f => !badFiles.includes(f.key))
      .map(f => ({ key: f.key, etag: fileFingerprint(f), size: f.size })))
  }

  const periodLabel = targetDate
    ? targetDate
    : (fromDate || toDate ? `${fromDate || fileSummary.minDate} ~ ${toDate || fileSummary.maxDate}` : '전체 기간')

  return {
    ...base,
    badFiles,
    totalInFile: allEntries.length,
    totalMatched: matchedEntries.length,
    processedCount: slice.length,
    importedCount,
    skippedCount,
    offset,
    nextOffset,
    hasMore,
    minDate: fileSummary.minDate,
    maxDate: fileSummary.maxDate,
    message: `타임라인 폴더(${folder || '/'}) 파일 ${changed.length}개 [${periodLabel}]: 신규 ${importedCount}건 추가, 중복 ${skippedCount}건 건너뜀`
      + (badFiles.length ? ` · 읽지 못한 파일 ${badFiles.length}개` : '')
  }
}
