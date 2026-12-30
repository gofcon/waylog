import type { StoredMemo } from './storageFolders'

export type MemoExpenseCategory = 'expense' | 'meal' | 'cafe' | 'shopping' | 'transport' | 'etc'

export const MEMO_EXPENSE_CATEGORIES: readonly string[] = ['expense', 'meal', 'cafe', 'shopping', 'transport', 'etc']

export interface ParsedMemoExpense {
  title: string
  merchant: string
  amount: number
  payMethod: string
  category: MemoExpenseCategory
  description: string
  isCancel: boolean
}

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

const PAYMENT_SIGNAL_RE = /(승인|결제|일시불|\d+개월\s*할부|할부|출금|환불|체크카드|신용카드|현장\s*결제|결제\s*완료|승인\s*취소|결제\s*취소)/i
const CANCEL_RE = /(승인\s*취소|결제\s*취소|취소\s*완료|환불)/i
const EXCLUDE_BALANCE_PREFIX_RE = /(누적|잔액|한도|포인트|적립|캐시백)\s*[:：]?\s*$/

const CAFE_KEYWORDS = ['스타벅스', '투썸', '메가커피', '메가mgc', '컴포즈', '이디야', '빽다방', '할리스', '폴바셋', '블루보틀', '카페', '커피', '베이커리', '파리바게뜨', '뚜레쥬르']
const MEAL_KEYWORDS = ['식당', '치킨', '피자', '버거', '맥도날드', '롯데리아', '버거킹', '배달의민족', '쿠팡이츠', '요기요', '김밥', '국밥', '분식', '라멘', '초밥', '고기', '삼겹살', '갈비', '포차', '주점']
const TRANSPORT_KEYWORDS = ['택시', '카카오t', '우버', '주유소', '하이패스', '코레일', 'srt', '고속버스', '주차장', '티머니', '교통카드', '지하철', '철도']
const SHOPPING_KEYWORDS = ['쿠팡', '네이버쇼핑', '올리브영', '다이소', '이마트', '홈플러스', '롯데마트', '코스트코', '편의점', 'gs25', 'cu', '세븐일레븐', '이마트24', '교보문고', '알라딘', '무신사', '마켓컬리']

function detectPayMethod(app: string | null, combinedText: string): string {
  const haystack = `${app || ''} ${combinedText}`
  for (const b of PAY_BRANDS) {
    if (b.pattern.test(haystack)) return b.label
  }
  for (const b of CARD_BRANDS) {
    if (b.pattern.test(haystack)) return b.label
  }
  return app?.trim() || '카드'
}

function extractAmount(text: string): number {
  const patterns = [
    /([\d,]{1,12})\s*원/g,
    /(?:₩|KRW)\s*([\d,]{1,12})/gi
  ]
  for (const re of patterns) {
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      const before = text.slice(Math.max(0, m.index - 12), m.index)
      if (EXCLUDE_BALANCE_PREFIX_RE.test(before)) continue
      const num = Number(String(m[1]).replace(/,/g, ''))
      if (Number.isFinite(num) && num > 0 && num <= 100_000_000) {
        return Math.round(num)
      }
    }
  }
  return 0
}

function extractMerchant(title: string | null, text: string): string {
  const combined = [title || '', text].filter(Boolean).join('\n')
  const explicit = combined.match(/(?:가맹점|사용처|결제처|이용처)\s*[:：]\s*([^\n|·]+)/)
  if (explicit?.[1]?.trim()) return explicit[1].trim().slice(0, 120)

  const segments = combined
    .split(/\r?\n|\s*\|\s*|\s*·\s*/)
    .map(s => s.trim())
    .filter(Boolean)

  const candidates: string[] = []
  for (const seg of segments) {
    if (/^(누적|잔액|한도|포인트|적립)/.test(seg)) continue
    const cleaned = seg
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
      .replace(/(승인\s*취소|결제\s*취소|취소\s*완료|현장\s*결제|결제\s*완료|결제\s*승인|카드\s*결제|일시불|\d+개월\s*할부|할부|승인|결제|취소|출금|체크카드|신용카드|국내|해외|완료|알림|내역|사용)/g, ' ')
      .replace(/^[\s\-:,./()]+|[\s\-:,./()]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()

    if (cleaned.length >= 2 && !/^\d+$/.test(cleaned)) {
      candidates.push(cleaned)
    }
  }

  return candidates.length ? candidates[candidates.length - 1]!.slice(0, 120) : '카드 결제'
}

function inferCategory(merchant: string, rawText: string, amount: number): MemoExpenseCategory {
  const target = `${merchant} ${rawText}`.toLowerCase()
  if (CAFE_KEYWORDS.some(k => target.includes(k))) return 'cafe'
  if (MEAL_KEYWORDS.some(k => target.includes(k))) return 'meal'
  if (TRANSPORT_KEYWORDS.some(k => target.includes(k))) return 'transport'
  if (SHOPPING_KEYWORDS.some(k => target.includes(k))) return 'shopping'
  if (amount >= 10000 && target.includes('식')) return 'meal'
  return 'expense'
}

/**
 * 저장소 메모/메시지(StoredMemo)가 결제/지출 내역인지 판별하고 파싱
 * - options.forcePay 가 true (pay/ 서브폴더)이면 결제 키워드 없이도 금액이 있으면 지출로 파싱
 * - 그 외에는 결제 신호(카드/페이 브랜드 또는 승인·결제·출금 키워드, 또는 expense/card 채널)와 금액이 모두 있을 때만 지출로 분류
 */
export function parseExpenseFromStoredMemo(
  memo: StoredMemo,
  options?: { forcePay?: boolean }
): ParsedMemoExpense | null {
  const combined = [memo.title || '', memo.text].filter(Boolean).join('\n').trim()
  if (!combined) return null

  const amount = extractAmount(combined)
  if (amount <= 0) return null

  if (!options?.forcePay) {
    const channel = (memo.channel || '').toLowerCase()
    const isExpenseChannel = channel === 'expense' || channel === 'card' || channel === 'payment'
    const hasBrand = PAY_BRANDS.some(b => b.pattern.test(`${memo.app || ''} ${combined}`))
      || CARD_BRANDS.some(b => b.pattern.test(`${memo.app || ''} ${combined}`))
    const hasSignal = PAYMENT_SIGNAL_RE.test(combined)
    if (!isExpenseChannel && !hasBrand && !hasSignal) return null
  }

  const isCancel = CANCEL_RE.test(combined)
  const payMethod = detectPayMethod(memo.app, combined)
  const merchant = extractMerchant(memo.title, memo.text)
  const title = isCancel && !merchant.startsWith('[취소]')
    ? `[취소] ${merchant}`.slice(0, 200)
    : merchant.slice(0, 200)
  const category = inferCategory(merchant, combined, amount)
  const description = isCancel
    ? `${payMethod} ${amount.toLocaleString()}원 결제 취소`
    : `${payMethod} ${amount.toLocaleString()}원 결제`

  return {
    title,
    merchant,
    amount,
    payMethod,
    category,
    description,
    isCancel
  }
}
