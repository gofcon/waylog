import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { randomUUID } from 'node:crypto';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const targetDate = body.date || new Date().toISOString().split('T')[0];
  const db = getDb();

  // 설정에서 크롬 경로 가져오기
  const settingRow = db.prepare("SELECT value FROM settings WHERE key = 'chrome_path'").get() as { value?: string } | undefined;
  let chromePath = settingRow?.value;

  if (!chromePath || !fs.existsSync(chromePath)) {
    if (process.env.LOCALAPPDATA) {
      chromePath = path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Default', 'History');
    }
  }

  if (!chromePath || !fs.existsSync(chromePath)) {
    return {
      success: false,
      message: `Chrome History 파일을 찾을 수 없습니다: ${chromePath || '경로 미설정'}`
    };
  }

  // 브라우저 락(Lock) 회피를 위해 임시 디렉터리로 복사
  const tempDbPath = path.join(os.tmpdir(), `chrome_history_${Date.now()}.db`);
  try {
    fs.copyFileSync(chromePath, tempDbPath);
  } catch (err: any) {
    return {
      success: false,
      message: `Chrome History 파일 복사 실패 (크롬 실행 중 잠금 또는 권한 문제): ${err.message}`
    };
  }

  let importedCount = 0;
  let chromeDb: Database.Database | null = null;

  try {
    chromeDb = new Database(tempDbPath, { readonly: true, fileMustExist: true });

    // Chromium 시간 변환 계산 (1601-01-01 기준 마이크로초)
    const startOfDay = new Date(`${targetDate}T00:00:00`).getTime();
    const endOfDay = new Date(`${targetDate}T23:59:59.999`).getTime();

    // unix epoch ms -> chromium microsecond
    const chromiumStart = (BigInt(Math.floor(startOfDay / 1000)) + 11644473600n) * 1000000n;
    const chromiumEnd = (BigInt(Math.floor(endOfDay / 1000)) + 11644473600n) * 1000000n;

    const query = `
      SELECT u.url, u.title, u.visit_count, u.last_visit_time
      FROM urls u
      WHERE u.last_visit_time BETWEEN ? AND ?
        AND u.title != ''
        AND u.url NOT LIKE 'chrome://%'
        AND u.url NOT LIKE 'chrome-extension://%'
        AND u.url NOT LIKE 'about:%'
      ORDER BY u.last_visit_time ASC
      LIMIT 100
    `;

    const rows = chromeDb.prepare(query).all(chromiumStart.toString(), chromiumEnd.toString()) as any[];

    // 일기 레코드 확보
    db.prepare('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)').run(targetDate, '', '');

    const insertEvent = db.prepare(`
      INSERT INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json)
      VALUES (?, ?, ?, 'chrome', 'browse', ?, ?, null, null, null, ?)
    `);

    for (const row of rows) {
      // 마이크로초 -> ISO timestamp 변환
      const unixSec = Number((BigInt(row.last_visit_time) / 1000000n) - 11644473600n);
      const isoTime = new Date(unixSec * 1000).toISOString();

      let domain = '';
      try {
        domain = new URL(row.url).hostname;
      } catch {
        domain = row.url;
      }

      insertEvent.run(
        randomUUID(),
        targetDate,
        isoTime,
        row.title || domain,
        row.url,
        JSON.stringify({
          url: row.url,
          domain,
          visitCount: row.visit_count
        })
      );
      importedCount++;
    }
  } catch (err: any) {
    return {
      success: false,
      message: `Chrome 방문 기록 쿼리 중 오류: ${err.message}`
    };
  } finally {
    if (chromeDb) {
      chromeDb.close();
    }
    if (fs.existsSync(tempDbPath)) {
      try {
        fs.unlinkSync(tempDbPath);
      } catch {
        // ignore
      }
    }
  }

  return {
    success: true,
    importedCount,
    message: `${targetDate} 기준 Chrome 방문 기록 ${importedCount}건을 타임라인에 추가했습니다.`
  };
});
