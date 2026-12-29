import type { Journal } from '#shared/types/domain'
import { buildJournalMarkdown, datedMarkdownKey, parseDraftMarkdown, type ParsedDraftMarkdown } from '#shared/utils/storageFolders'
import type { WaylogDb } from './db'
import { getJournal, resolveJournalOwner } from './journalStore'
import { runInBackground } from './runInBackground'
import { getS3ObjectText, putS3Object } from './s3Client'
import { getUserStorage, type UserStorage } from './userStorage'

/** 일기 md 를 저장소에 쓴 결과. none = 저장소 미등록 */
export type JournalFileResult = 'saved' | 'none' | 'readOnly' | 'failed'

async function putJournalFile(storage: UserStorage, journal: Journal): Promise<void> {
  await putS3Object(
    storage.s3,
    datedMarkdownKey(storage.journalsFolder, journal.date),
    Buffer.from(buildJournalMarkdown(journal), 'utf8'),
    'text/markdown; charset=utf-8'
  )
}

/** 저장된 일기를 저장소의 md 파일로 씀. DB 저장은 이미 끝났으므로 실패해도 오류를 던지지 않음 */
export async function writeJournalFiles(db: WaylogDb, userId: string, dates: string[]): Promise<{ result: JournalFileResult, savedCount: number, failedCount: number }> {
  const done = (result: JournalFileResult, savedCount = 0, failedCount = 0) => ({ result, savedCount, failedCount })
  try {
    const storage = await getUserStorage(db, userId)
    if (!storage) return done('none')
    if (storage.readOnly) return done('readOnly')

    const owner = await resolveJournalOwner(db, userId)
    let savedCount = 0
    let failedCount = 0
    for (let i = 0; i < dates.length; i += 5) {
      const results = await Promise.allSettled(dates.slice(i, i + 5).map(async (date) => {
        const journal = await getJournal(db, owner, date)
        if (journal) await putJournalFile(storage, journal)
      }))
      for (const r of results) {
        if (r.status === 'fulfilled') {
          savedCount++
        } else {
          failedCount++
          console.warn('[journal storage] 일기 파일 쓰기 실패:', getErrorMessage(r.reason))
        }
      }
    }
    return done(failedCount ? 'failed' : 'saved', savedCount, failedCount)
  } catch (err: unknown) {
    console.warn('[journal storage] 일기 파일 쓰기 실패:', getErrorMessage(err))
    return done('failed', 0, dates.length)
  }
}

/** 활동 반영 · 취소처럼 일기 본문이 함께 바뀐 뒤 md 파일도 맞춤 (응답을 기다리게 하지 않음) */
export async function writeJournalFilesInBackground(db: WaylogDb, userId: string, dates: string[]): Promise<void> {
  if (!dates.length) return
  await runInBackground('journal storage', () => writeJournalFiles(db, userId, dates))
}

/**
 * 저장소의 일기 초안. 없으면 null, 저장소 오류는 그대로 던짐
 * - GTrace 는 {초안 폴더}/YYYY/MM/YYYY-MM-DD.md 로 올림. 폴더 바로 아래에 둔 파일도 읽음
 */
export async function readJournalDraft(db: WaylogDb, userId: string, date: string): Promise<ParsedDraftMarkdown | null> {
  const storage = await getUserStorage(db, userId)
  if (!storage?.draftsFolder) return null
  for (const key of [datedMarkdownKey(storage.draftsFolder, date), `${storage.draftsFolder}${date}.md`]) {
    try {
      const { text } = await getS3ObjectText(storage.s3, key)
      if (text.trim()) return parseDraftMarkdown(text)
    } catch (err: unknown) {
      if ((err as { statusCode?: number }).statusCode !== 404) throw err
    }
  }
  return null
}
