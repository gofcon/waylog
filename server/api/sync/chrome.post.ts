import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import type { Client } from '@libsql/client/http'
import { getDb, isVercelEnvironment } from '../../utils/db'
import { getTodayKst, isValidDateStr, toKstLocalIso } from '#shared/utils/date'

const CHROMIUM_EPOCH_OFFSET_SEC = BigInt('11644473600')
const MICROSECONDS_PER_SEC = BigInt(1000000)
const END_OF_SEC_MICROSECONDS = BigInt(999999)

function generateChromeEventId(timestamp: string, url: string): string {
  return createHash('md5').update(`chrome:${timestamp}:${url}`).digest('hex')
}

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  if (isVercelEnvironment()) {
    return {
      success: false,
      message: 'Vercel 클라우드 환경에서는 로컬 PC의 Chrome History 파일을 직접 읽을 수 없습니다.'
    }
  }

  const body = (await readBody(event).catch(() => ({}))) || {}
  const targetDate = typeof body.date === 'string' && body.date.trim() ? body.date.trim() : getTodayKst()

  if (!isValidDateStr(targetDate)) {
    throw createError({
      statusCode: 400,
      statusMessage: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)'
    })
  }

  const db = await getDb()

  // 설정에서 크롬 경로 가져오기
  const settingRow = await db.get<{ value?: string }>('SELECT value FROM settings WHERE key = \'chrome_path\'')
  let chromePath = settingRow?.value

  if (!chromePath || !fs.existsSync(chromePath)) {
    if (process.env.LOCALAPPDATA) {
      chromePath = path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Default', 'History')
    }
  }

  if (!chromePath || !fs.existsSync(chromePath)) {
    return {
      success: false,
      message: `Chrome History 파일을 찾을 수 없습니다: ${chromePath || '경로 미설정'}`
    }
  }

  // 브라우저 락(Lock) 회피를 위해 임시 디렉터리로 복사
  const tempDbPath = path.join(os.tmpdir(), `chrome_history_${Date.now()}.db`)
  try {
    fs.copyFileSync(chromePath, tempDbPath)
  } catch (err: unknown) {
    return {
      success: false,
      message: `Chrome History 파일 복사 실패 (크롬 실행 중 잠금 또는 권한 문제): ${getErrorMessage(err)}`
    }
  }

  let importedCount = 0
  let skippedCount = 0
  const localRequire = createRequire(import.meta.url)
  const localLibsqlPkg = '@libsql/' + 'client'
  const { createClient } = localRequire(localLibsqlPkg) as {
    createClient: (cfg: { url: string }) => Client
  }
  const chromeClient = createClient({ url: pathToFileURL(tempDbPath).href })

  try {
    // KST(+09:00) 기준 일자 범위를 Chromium epoch(1601-01-01 기준 마이크로초)로 변환
    const startOfDay = new Date(`${targetDate}T00:00:00+09:00`).getTime()
    const endOfDay = new Date(`${targetDate}T23:59:59.999+09:00`).getTime()

    const chromiumStart = (BigInt(Math.floor(startOfDay / 1000)) + CHROMIUM_EPOCH_OFFSET_SEC) * MICROSECONDS_PER_SEC
    const chromiumEnd = (BigInt(Math.floor(endOfDay / 1000)) + CHROMIUM_EPOCH_OFFSET_SEC) * MICROSECONDS_PER_SEC + END_OF_SEC_MICROSECONDS

    const rs = await chromeClient.execute({
      sql: `
        SELECT u.url, u.title, u.visit_count, u.last_visit_time
        FROM urls u
        WHERE u.last_visit_time BETWEEN ? AND ?
          AND u.title != ''
          AND u.url NOT LIKE 'chrome://%'
          AND u.url NOT LIKE 'chrome-extension://%'
          AND u.url NOT LIKE 'about:%'
        ORDER BY u.last_visit_time ASC
        LIMIT 100
      `,
      args: [chromiumStart.toString(), chromiumEnd.toString()]
    })

    await db.transaction(async (tx) => {
      await tx.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)', [targetDate, '', ''])

      for (const row of rs.rows) {
        const url = String(row.url ?? row[0] ?? '')
        const title = String(row.title ?? row[1] ?? '')
        const visitCount = Number(row.visit_count ?? row[2] ?? 1)
        const lastVisitRaw = row.last_visit_time ?? row[3] ?? 0

        const unixSec = Number((BigInt(String(lastVisitRaw)) / MICROSECONDS_PER_SEC) - CHROMIUM_EPOCH_OFFSET_SEC)
        const kstTime = toKstLocalIso(unixSec * 1000)
        const eventId = generateChromeEventId(kstTime, url)

        let domain: string
        try {
          domain = new URL(url).hostname
        } catch {
          domain = url
        }

        const res = await tx.run(
          `
          INSERT OR IGNORE INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id)
          VALUES (?, ?, ?, 'chrome', 'browse', ?, ?, null, null, null, ?, ?)
        `,
          [
            eventId,
            targetDate,
            kstTime,
            title || domain,
            url,
            JSON.stringify({ url, domain, visitCount }),
            session.user.id
          ]
        )
        if (res.changes > 0) importedCount++
        else skippedCount++
      }
    })
  } catch (err: unknown) {
    return {
      success: false,
      message: `Chrome 방문 기록 쿼리 중 오류: ${getErrorMessage(err)}`
    }
  } finally {
    try {
      chromeClient.close()
    } catch { /* ignore */ }
    if (fs.existsSync(tempDbPath)) {
      try {
        fs.unlinkSync(tempDbPath)
      } catch { /* ignore */ }
    }
  }

  return {
    success: true,
    importedCount,
    skippedCount,
    message: `${targetDate} 기준 Chrome 방문 기록 신규 ${importedCount}건 추가 (중복 ${skippedCount}건 건너뜀).`
  }
})
