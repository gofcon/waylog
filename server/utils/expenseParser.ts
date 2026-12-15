import { createHash } from 'node:crypto'

export type ExpenseCategory = 'expense' | 'meal' | 'cafe' | 'shopping' | 'transport' | 'etc'

export interface ExpensePayloadInput {
  title?: string
  merchant?: string
  amount?: number | string
  payMethod?: string
  card?: string
  category?: string
  description?: string
  timestamp?: string | number
  rawText?: string
  rawSms?: string
  notificationTitle?: string
  notificationBody?: string
  appName?: string
  isCancel?: boolean
  userId?: string
  deviceId?: string
  lat?: number | null
  lng?: number | null
}

export interface ParsedExpenseResult {
  dedupId: string
  dateStr: string
  timestamp: string
  title: string
  merchant: string
  amount: number
  payMethod: string
  category: ExpenseCategory
  description: string
  isCancel: boolean
  rawText?: string
  appName?: string
}

/**
 * MacroDroid / iOS 단축어 / 폼 전송 등 다양한 형식의 결제 웹훅 본문을 안전하게 파싱
 * - MacroDroid `{notification}`에 줄바꿈(\n)이 그대로 삽입되어 JSON이 깨지는 경우 자동 복구
 * - application/x-www-form-urlencoded 및 순수 텍스트(rawText) 폴백 지원
 */
export function parseFlexibleWebhookBody(
  rawBody: string,
  contentType = ''
): Record<string, unknown> {
  const trimmed = String(rawBody || '').trim()
  if (!trimmed) return {}

  // 1) 표준 JSON 파싱
  try {
    const parsed = JSON.parse(trimmed)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch { /* fall through */ }

  // 2) application/x-www-form-urlencoded
  if (contentType.toLowerCase().includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(trimmed)
    const obj: Record<string, unknown> = {}
    for (const [k, v] of params.entries()) {
      obj[k] = v
    }
    if (Object.keys(obj).length > 0) return obj
  }

  // 3) JSON 문자열 내부의 이스케이프되지 않은 제어문자(\r, \n, \t) 복구 후 재파싱
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    let inString = false
    let escaped = false
    let sanitized = ''
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i]!
      if (escaped) {
        sanitized += ch
        escaped = false
        continue
      }
      if (ch === '\\') {
        sanitized += ch
        escaped = true
        continue
      }
      if (ch === '"') {
        inString = !inString
        sanitized += ch
        continue
      }
      if (inString) {
        if (ch === '\r') {
          continue
        }
        if (ch === '\n') {
          sanitized += '\\n'
          continue
        }
        if (ch === '\t') {
          sanitized += '\\t'
          continue
        }
      }
      sanitized += ch
    }

    try {
      const parsed = JSON.parse(sanitized)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch { /* fall through */ }
  }

  // 4) 일반 텍스트 본문은 원문(rawText)으로 수용
  return { rawText: trimmed }
}

const ALLOWED_CATEGORIES = new Set<ExpenseCategory>([
  'expense',
  'meal',
  'cafe',
  'shopping',
  'transport',
  'etc'
])

const PAY_BRANDS: { pattern: RegExp, label: string }[] = [
  { pattern: /삼성\s*(페이|월렛)|samsung\s*(pay|wallet)/i, label: '삼성페이' },
  { pattern: /네이버\s*페이|naver\s*pay/i, label: '네이버페이' },
  { pattern: /토스\s*페이|toss\s*pay/i, label: '토스페이' },
  { pattern: /토스\s*뱅크|toss\s*bank/i, label: '토스뱅크' },
  { pattern: /카카오\s*페이|kakao\s*pay/i, label: '카카오페이' },
  { pattern: /애플\s*페이|apple\s*pay/i, label: '애플페이' },
  { pattern: /페이코|payco/i, label: '페이코' },
  { pattern: /제로\s*페이|zero\s*pay/i, label: '제로페이' }
]

const CARD_BRANDS: { pattern: RegExp, label: string }[] = [
  { pattern: /신한\s*(카드|체크|SOL|쏠)/i, label: '신한카드' },
  { pattern: /현대\s*카드/i, label: '현대카드' },
  { pattern: /(KB)?\s*국민\s*(카드|체크)/i, label: 'KB국민카드' },
  { pattern: /삼성\s*카드/i, label: '삼성카드' },
  { pattern: /하나\s*(카드|체크)/i, label: '하나카드' },
  { pattern: /우리\s*(카드|체크)/i, label: '우리카드' },
  { pattern: /롯데\s*(카드|체크)/i, label: '롯데카드' },
  { pattern: /(NH)?\s*농협\s*(카드|체크)/i, label: 'NH농협카드' },
  { pattern: /카카오\s*뱅크/i, label: '카카오뱅크' },
  { pattern: /케이\s*뱅크/i, label: '케이뱅크' },
  { pattern: /BC\s*카드|비씨\s*카드/i, label: 'BC카드' },
  { pattern: /IBK|기업\s*은행\s*카드|기업\s*카드/i, label: 'IBK기업카드' }
]

const CAFE_KEYWORDS = [
  '스타벅스', '투썸', '메가커피', '메가mgc', '컴포즈', '이디야', '빽다방', '할리스',
  '폴바셋', '블루보틀', '엔제리너스', '탐앤탐스', '더벤티', '매머드', '커피빈',
  '카페', '커피', 'coffee', 'cafe', '베이커리', '파리바게뜨', '뚜레쥬르', '성심당'
]

const MEAL_KEYWORDS = [
  '식당', '음식점', '김밥', '국밥', '냉면', '라멘', '초밥', '스시', '치킨', '피자',
  '버거', '맥도날드', '버거킹', '롯데리아', '서브웨이', '분식', '삼겹', '갈비', '한우',
  '돈까스', '칼국수', '짬뽕', '짜장', '배달의민족', '우아한형제들', '쿠팡이츠', '요기요',
  '포차', '호프', '술집', '이자카야', '국수', '설렁탕', '순대국', '찌개', '보쌈', '족발'
]

const TRANSPORT_KEYWORDS = [
  '택시', '카카오t', '카카오모빌리티', '티머니', '교통', '버스', '지하철', '코레일', 'srt',
  '주유소', 'sk에너지', 'gs칼텍스', 's-oil', '에쓰오일', '현대오일', '충전소', '하이패스',
  '주차장', '주차', '톨게이트', '도로공사', '항공', '대한항공', '아시아나', '진에어', '제주항공'
]

const SHOPPING_KEYWORDS = [
  '쿠팡', '올리브영', '다이소', 'gs25', 'cu ', '씨유', '세븐일레븐', '이마트24', '미니스톱',
  '이마트', '홈플러스', '롯데마트', '코스트코', '트레이더스', '마켓컬리', '무신사',
  '교보문고', '영풍문고', '알라딘', '백화점', '아울렛', '유니클로', '네이버쇼핑', '11번가', 'g마켓', '마트', '편의점'
]

function formatKstDateTime(dateObj: Date): { dateStr: string, timestamp: string } {
  const kst = new Date(dateObj.getTime() + 9 * 60 * 60 * 1000)
  const y = kst.getUTCFullYear()
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0')
  const d = String(kst.getUTCDate()).padStart(2, '0')
  const hh = String(kst.getUTCHours()).padStart(2, '0')
  const mm = String(kst.getUTCMinutes()).padStart(2, '0')
  const ss = String(kst.getUTCSeconds()).padStart(2, '0')
  return {
    dateStr: `${y}-${m}-${d}`,
    timestamp: `${y}-${m}-${d}T${hh}:${mm}:${ss}`
  }
}

function resolveTimestampKst(rawTs: string | number | undefined, combinedText: string): { dateStr: string, timestamp: string } {
  if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
    const ms = rawTs < 1e12 ? rawTs * 1000 : rawTs
    return formatKstDateTime(new Date(ms))
  }

  if (typeof rawTs === 'string' && rawTs.trim()) {
    const s = rawTs.trim()
    // 이미 KST 로컬 ISO 포맷 (타임존 접미사 없음)
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) {
      const normalized = s.length === 16 ? `${s}:00` : s
      return { dateStr: normalized.slice(0, 10), timestamp: normalized }
    }
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) {
      const normalized = s.replace(' ', 'T')
      const full = normalized.length === 16 ? `${normalized}:00` : normalized
      return { dateStr: full.slice(0, 10), timestamp: full }
    }
    const parsed = new Date(s)
    if (!Number.isNaN(parsed.getTime())) {
      return formatKstDateTime(parsed)
    }
  }

  // 푸시 원문 내 MM/DD HH:mm 패턴 파싱 (예: 12/07 12:30)
  const nowKst = formatKstDateTime(new Date())
  const textDateMatch = combinedText.match(/\b(\d{1,2})[./-](\d{1,2})\s+(\d{1,2}):(\d{2})\b/)
  if (textDateMatch) {
    const year = nowKst.dateStr.slice(0, 4)
    const month = textDateMatch[1].padStart(2, '0')
    const day = textDateMatch[2].padStart(2, '0')
    const hh = textDateMatch[3].padStart(2, '0')
    const mm = textDateMatch[4].padStart(2, '0')
    const dateStr = `${year}-${month}-${day}`
    return { dateStr, timestamp: `${dateStr}T${hh}:${mm}:00` }
  }

  return nowKst
}

function extractAmountFromText(text: string): number {
  if (!text) return 0

  // 누적/잔액/한도/포인트 문구 제거 후 결제 금액 우선 추출
  const cleanedLines = text
    .split(/\r?\n/)
    .map(line => line.replace(/(누적|잔액|이용한도|잔여한도|포인트|적립)\s*[:-]?\s*[\d,]+\s*원?/g, ''))
    .join('\n')

  const wonMatch = cleanedLines.match(/([\d,]{2,})\s*원/)
  if (wonMatch) {
    const val = Number(wonMatch[1].replace(/,/g, ''))
    if (Number.isFinite(val) && val > 0) return Math.round(val)
  }

  const krwMatch = cleanedLines.match(/(?:₩|KRW)\s*([\d,]+)/i)
  if (krwMatch) {
    const val = Number(krwMatch[1].replace(/,/g, ''))
    if (Number.isFinite(val) && val > 0) return Math.round(val)
  }

  return 0
}

function detectPayMethod(input: ExpensePayloadInput, combinedText: string): string {
  const explicit = String(input.payMethod || input.card || '').trim()
  if (explicit) return explicit.slice(0, 80)

  const searchTarget = `${input.appName || ''} ${combinedText}`
  let payBrand = ''
  let cardBrand = ''

  for (const item of PAY_BRANDS) {
    if (item.pattern.test(searchTarget)) {
      payBrand = item.label
      break
    }
  }
  for (const item of CARD_BRANDS) {
    if (item.pattern.test(searchTarget)) {
      cardBrand = item.label
      break
    }
  }

  if (payBrand && cardBrand && !cardBrand.includes(payBrand.replace('페이', ''))) {
    return `${payBrand} · ${cardBrand}`
  }
  if (payBrand) return payBrand
  if (cardBrand) return cardBrand

  const appName = String(input.appName || '').trim()
  if (appName) return appName.slice(0, 60)
  return '카드'
}

function extractMerchantFromText(titleText: string, bodyText: string): string {
  const combined = [bodyText, titleText].filter(Boolean).join('\n').trim()
  if (!combined) return '카드 결제'

  // 1) 명시적 라벨: "가맹점: 스타벅스 강남점"
  const labeled = combined.match(/(?:가맹점|사용처|결제처|상호)\s*[:：]\s*([^\n|]+)/)
  if (labeled && labeled[1].trim()) {
    return labeled[1].trim().slice(0, 120)
  }

  // 2) "결제(배달의민족)" / "승인(스타벅스)" 형태
  const parenMerchant = combined.match(/(?:결제|승인|사용)(?:완료|취소)?\s*\(([^)\d][^)]+)\)/)
  if (parenMerchant && parenMerchant[1].trim() && !/일시불|할부|체크|신용/.test(parenMerchant[1])) {
    return parenMerchant[1].trim().slice(0, 120)
  }

  // 3) 구분자("|", "·", "/") 형태에서 금액/키워드가 아닌 세그먼트 선택
  const rawSegments = combined
    .split(/\r?\n|\s*\|\s*|\s*·\s*/)
    .map(s => s.trim())
    .filter(Boolean)

  const candidates: string[] = []
  for (const seg of rawSegments) {
    if (/^(누적|잔액|한도|포인트|적립)/.test(seg)) continue

    const s = seg
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\(\s*\d{2,4}\s*\)/g, ' ')
      .replace(/\*+\d{2,4}/g, ' ')
      .replace(/(?:₩|KRW)\s*[\d,]+/gi, ' ')
      .replace(/[\d,]+\s*원/g, ' ')
      .replace(/\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/g, ' ')
      .replace(/\b\d{1,2}[./-]\d{1,2}\b/g, ' ')
      .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')
      .replace(/[가-힣]\*[가-힣]?님?/g, ' ')
      .replace(/(삼성\s*페이|삼성\s*월렛|네이버\s*페이|토스\s*페이|토스\s*뱅크|카카오\s*페이|카카오\s*뱅크|애플\s*페이|페이코|제로\s*페이)/gi, ' ')
      .replace(/((?:KB|NH|IBK|BC)?\s*(?:신한|현대|국민|삼성|하나|우리|롯데|농협|기업|케이뱅크|비씨)\s*(?:카드|체크카드|신용카드|체크|SOL|쏠)?)/gi, ' ')
      .replace(/\b(ZERO|CHECK|CREDIT|APPLE\s*PAY|SAMSUNG\s*PAY|NAVER\s*PAY|TOSS\s*PAY)\b/gi, ' ')
      .replace(/(승인\s*취소|결제\s*취소|취소\s*완료|현장\s*결제|결제\s*완료|결제\s*승인|카드\s*결제|일시불|\d+개월\s*할부|할부|승인|결제|취소|출금|체크카드|신용카드|국내|해외|완료|알림|내역|사용)/g, ' ')
      .replace(/^[\s\-:,./()]+|[\s\-:,./()]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()

    if (s.length >= 2 && !/^\d+$/.test(s)) {
      candidates.push(s)
    }
  }

  if (candidates.length > 0) {
    // 가장 구체적인(대개 마지막 또는 가장 긴) 가맹점명 후보 선택
    return candidates[candidates.length - 1].slice(0, 120)
  }

  return '카드 결제'
}

export function inferExpenseCategory(merchant: string, rawText = '', amount = 0): ExpenseCategory {
  const target = `${merchant} ${rawText}`.toLowerCase()
  if (CAFE_KEYWORDS.some(k => target.includes(k))) return 'cafe'
  if (MEAL_KEYWORDS.some(k => target.includes(k))) return 'meal'
  if (TRANSPORT_KEYWORDS.some(k => target.includes(k))) return 'transport'
  if (SHOPPING_KEYWORDS.some(k => target.includes(k))) return 'shopping'
  if (amount >= 10000 && target.includes('식')) return 'meal'
  return 'expense'
}

export function parseExpensePayload(input: ExpensePayloadInput): ParsedExpenseResult {
  const notifTitle = String(input.notificationTitle || '').trim()
  const notifBody = String(input.notificationBody || input.rawText || input.rawSms || '').trim()
  const combinedText = [notifTitle, notifBody].filter(Boolean).join('\n').trim()

  const isCancel
    = Boolean(input.isCancel)
      || /(승인\s*취소|결제\s*취소|취소\s*완료|환불)/i.test(`${input.title || ''} ${input.merchant || ''} ${combinedText}`)

  let amount = 0
  if (input.amount !== undefined && input.amount !== null && String(input.amount).trim() !== '') {
    const cleanedNum = Number(String(input.amount).replace(/[^\d.-]/g, ''))
    if (Number.isFinite(cleanedNum) && cleanedNum >= 0) {
      amount = Math.round(cleanedNum)
    }
  }
  if (amount === 0 && combinedText) {
    amount = extractAmountFromText(combinedText)
  }

  const payMethod = detectPayMethod(input, combinedText)
  const explicitMerchant = String(input.merchant || input.title || '').trim()
  const merchant = (explicitMerchant || extractMerchantFromText(notifTitle, notifBody)).slice(0, 200)
  const title = isCancel && !merchant.startsWith('[취소]')
    ? `[취소] ${merchant}`.slice(0, 200)
    : merchant

  const { dateStr, timestamp } = resolveTimestampKst(input.timestamp, combinedText)

  const rawCategory = typeof input.category === 'string' ? input.category.trim().toLowerCase() : ''
  const category: ExpenseCategory = ALLOWED_CATEGORIES.has(rawCategory as ExpenseCategory)
    ? (rawCategory as ExpenseCategory)
    : inferExpenseCategory(merchant, combinedText, amount)

  const defaultDesc = isCancel
    ? `${payMethod} ${amount.toLocaleString()}원 결제 취소`
    : `${payMethod} ${amount.toLocaleString()}원 결제`
  const description = String(input.description || defaultDesc).trim().slice(0, 500)

  const dedupSeed = `${dateStr}|${timestamp.slice(0, 16)}|${amount}|${merchant.toLowerCase()}|${payMethod.toLowerCase()}|${isCancel ? 'cancel' : 'ok'}`
  const dedupId = `card_${createHash('md5').update(dedupSeed).digest('hex').slice(0, 24)}`

  return {
    dedupId,
    dateStr,
    timestamp,
    title,
    merchant,
    amount,
    payMethod,
    category,
    description,
    isCancel,
    rawText: combinedText ? combinedText.slice(0, 1000) : undefined,
    appName: input.appName ? String(input.appName).trim().slice(0, 80) : undefined
  }
}
