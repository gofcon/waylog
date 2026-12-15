import { getDb } from '../../utils/db'
import { ingestExpenseEvent } from '../../utils/expenseIngest'
import type { ExpensePayloadInput } from '../../utils/expenseParser'
import { resolveLocationActor } from '../../utils/security'

const MAX_IMPORT_ITEMS = 500
const MAX_CONTENT_BYTES = 4 * 1024 * 1024

function parseCsvRow(line: string, delimiter: string): string[] {
  const cols: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      cols.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cols.push(current.trim())
  return cols
}

function normalizeHeader(h: string): string {
  return h.replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s_-]+/g, '')
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const val = obj[k]
    if (typeof val === 'string' && val.trim()) return val.trim()
    if (typeof val === 'number' && Number.isFinite(val)) return String(val)
  }
  return ''
}

function parseJsonExpenses(content: string): ExpensePayloadInput[] {
  const parsed = JSON.parse(content)
  const arr: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.items)
      ? parsed.items
      : Array.isArray(parsed?.expenses)
        ? parsed.expenses
        : Array.isArray(parsed?.records)
          ? parsed.records
          : parsed && typeof parsed === 'object'
            ? [parsed]
            : []

  const results: ExpensePayloadInput[] = []
  for (const item of arr) {
    if (typeof item === 'string' && item.trim()) {
      results.push({ rawText: item.trim() })
      continue
    }
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const rawText = pickString(rec, ['rawText', 'raw_text', 'rawSms', 'notificationBody', 'text', 'message', '원문', '내용'])
    const merchant = pickString(rec, ['merchant', 'title', 'store', 'place', '가맹점', '가맹점명', '이용가맹점', '사용처'])
    const amountRaw = pickString(rec, ['amount', 'price', 'total', '금액', '승인금액', '이용금액', '결제금액'])
    const payMethod = pickString(rec, ['payMethod', 'pay_method', 'card', 'cardName', '카드', '카드명', '결제수단'])
    const category = pickString(rec, ['category', '분류', '카테고리'])
    const dateVal = pickString(rec, ['timestamp', 'datetime', 'date', 'paidAt', '일시', '이용일시', '승인일시', '결제일시', '이용일', '날짜'])
    const timeVal = pickString(rec, ['time', '시간', '이용시간', '승인시간'])
    const timestamp = dateVal && timeVal && !dateVal.includes(':') ? `${dateVal} ${timeVal}` : dateVal

    if (!rawText && !merchant && !amountRaw) continue
    results.push({
      merchant: merchant || undefined,
      title: merchant || undefined,
      amount: amountRaw || undefined,
      payMethod: payMethod || undefined,
      category: category || undefined,
      timestamp: timestamp || undefined,
      rawText: rawText || undefined
    })
  }
  return results
}

function parseCsvExpenses(content: string): ExpensePayloadInput[] {
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
  if (lines.length === 0) return []

  const firstLine = lines[0]!
  const tabCount = (firstLine.match(/\t/g) || []).length
  const commaCount = (firstLine.match(/,/g) || []).length
  const delimiter = tabCount > commaCount ? '\t' : ','

  const headerCols = parseCsvRow(firstLine, delimiter).map(normalizeHeader)
  const findIdx = (candidates: string[]) => headerCols.findIndex(h => candidates.some(c => h === c || h.includes(c)))

  const idxMerchant = findIdx(['가맹점', '사용처', '상호', 'merchant', 'title', 'store', '내역'])
  const idxAmount = findIdx(['이용금액', '승인금액', '결제금액', '금액', 'amount', 'price'])
  const idxDate = findIdx(['이용일시', '승인일시', '결제일시', '거래일시', '이용일', '승인일', '결제일', '날짜', 'timestamp', 'date'])
  const idxTime = findIdx(['이용시간', '승인시간', '결제시간', '시간', 'time'])
  const idxCard = findIdx(['카드명', '결제수단', '카드', 'card', 'paymethod', 'method'])
  const idxCategory = findIdx(['업종', '분류', '카테고리', 'category'])
  const idxStatus = findIdx(['상태', '승인상태', '취소', 'status'])

  const hasStructuredHeader = idxMerchant >= 0 || idxAmount >= 0

  if (!hasStructuredHeader) {
    return lines.map(rawText => ({ rawText }))
  }

  const results: ExpensePayloadInput[] = []
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvRow(lines[i]!, delimiter)
    const merchant = idxMerchant >= 0 ? (cols[idxMerchant] || '') : ''
    const amountRaw = idxAmount >= 0 ? (cols[idxAmount] || '') : ''
    const dateVal = idxDate >= 0 ? (cols[idxDate] || '') : ''
    const timeVal = idxTime >= 0 ? (cols[idxTime] || '') : ''
    const payMethod = idxCard >= 0 ? (cols[idxCard] || '') : ''
    const category = idxCategory >= 0 ? (cols[idxCategory] || '') : ''
    const status = idxStatus >= 0 ? (cols[idxStatus] || '') : ''

    if (!merchant && !amountRaw) continue
    const cleanDate = dateVal.replace(/\./g, '-').replace(/\//g, '-')
    const timestamp = cleanDate && timeVal && !cleanDate.includes(':')
      ? `${cleanDate} ${timeVal}`
      : cleanDate
    const isCancel = /취소|cancel|refund/i.test(status) || /^-\s*\d/.test(amountRaw)

    results.push({
      merchant: merchant || undefined,
      title: merchant || undefined,
      amount: amountRaw.replace(/^-/, '').trim() || undefined,
      payMethod: payMethod || undefined,
      category: category || undefined,
      timestamp: timestamp || undefined,
      isCancel,
      rawText: cols.join(' ')
    })
  }
  return results
}

function parseTextExpenses(content: string): ExpensePayloadInput[] {
  const cleaned = content.replace(/^\uFEFF/, '').trim()
  if (!cleaned) return []

  // 빈 줄로 구분된 블록이 있으면 블록 단위, 아니면 줄 단위 파싱
  const blocks = /\r?\n\s*\r?\n/.test(cleaned)
    ? cleaned.split(/\r?\n\s*\r?\n/).map(b => b.trim()).filter(Boolean)
    : cleaned.split(/\r?\n/).map(l => l.trim()).filter(Boolean)

  return blocks.map(rawText => ({ rawText }))
}

/**
 * 카드 이용내역 / Pay 결제 알림 파일(.csv · .json · .txt) 일괄 가져오기
 */
export default defineEventHandler(async (event) => {
  const [body, db, actor] = await Promise.all([
    readBody(event).catch(() => ({})),
    getDb(),
    resolveLocationActor(event)
  ])

  const fileContent = typeof body?.fileContent === 'string' ? body.fileContent : ''
  const fileName = typeof body?.fileName === 'string' ? body.fileName.trim() : 'expenses.csv'

  if (!fileContent.trim()) {
    throw createError({
      statusCode: 400,
      statusMessage: '업로드된 파일 내용이 비어 있습니다.'
    })
  }

  if (Buffer.byteLength(fileContent, 'utf8') > MAX_CONTENT_BYTES) {
    throw createError({
      statusCode: 413,
      statusMessage: '파일 크기는 최대 4MB까지 지원합니다.'
    })
  }

  const lowerName = fileName.toLowerCase()
  let entries: ExpensePayloadInput[]
  try {
    if (lowerName.endsWith('.json') || fileContent.trim().startsWith('[') || fileContent.trim().startsWith('{')) {
      entries = parseJsonExpenses(fileContent)
    } else if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv')) {
      entries = parseCsvExpenses(fileContent)
    } else {
      entries = parseTextExpenses(fileContent)
    }
  } catch (err: unknown) {
    throw createError({
      statusCode: 400,
      statusMessage: `파일 형식을 해석하지 못했습니다: ${getErrorMessage(err)}`
    })
  }

  if (entries.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '파일에서 등록 가능한 결제 내역을 찾지 못했습니다.'
    })
  }

  const limited = entries.slice(0, MAX_IMPORT_ITEMS)
  const userId = actor.isAuthenticated ? actor.userId : undefined

  let insertedCount = 0
  let duplicateCount = 0
  let skippedCount = 0

  for (const item of limited) {
    const res = await ingestExpenseEvent(db, {
      ...item,
      userId
    })
    if (res.inserted) {
      insertedCount++
    } else if (res.duplicate) {
      duplicateCount++
    } else {
      skippedCount++
    }
  }

  const truncated = entries.length > MAX_IMPORT_ITEMS
  const dupSuffix = duplicateCount > 0 ? ` (중복 ${duplicateCount}건 건너뜀)` : ''
  const truncSuffix = truncated ? ` · 최대 ${MAX_IMPORT_ITEMS}건까지 처리` : ''
  const message = insertedCount > 0
    ? `[${fileName}] 총 ${limited.length}건 중 ${insertedCount}건 등록 완료${dupSuffix}${truncSuffix}`
    : `[${fileName}] ${limited.length}건 확인 · 새로 등록된 내역이 없습니다. (중복 ${duplicateCount}건)`

  return {
    success: true,
    fileName,
    totalCount: limited.length,
    insertedCount,
    duplicateCount,
    skippedCount,
    truncated,
    message
  }
})
