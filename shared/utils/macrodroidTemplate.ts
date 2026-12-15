export interface KoreanPayAppOption {
  packageName: string
  appName: string
}

/**
 * 한국 주요 간편결제(Pay) 및 카드사 안드로이드 패키지 목록
 * (MacroDroid NotificationTrigger 기본 모니터링 대상으로 포함)
 */
export const KOREAN_PAY_APPS: KoreanPayAppOption[] = [
  { packageName: 'com.samsung.android.spay', appName: '삼성월렛' },
  { packageName: 'com.naverfin.payapp', appName: '네이버페이' },
  { packageName: 'com.nhn.android.search', appName: '네이버' },
  { packageName: 'viva.republica.toss', appName: '토스' },
  { packageName: 'com.kakaopay.app', appName: '카카오페이' },
  { packageName: 'com.shcard.smartpay', appName: '신한 SOL페이' },
  { packageName: 'com.hyundaicard.appcard', appName: '현대카드' },
  { packageName: 'com.kbcard.cxh.appcard', appName: 'KB Pay' },
  { packageName: 'kr.co.samsungcard.mpocket', appName: '삼성카드' },
  { packageName: 'com.lcacApp', appName: '디지로카(롯데카드)' },
  { packageName: 'com.hanaskcard.paycla', appName: '하나페이' },
  { packageName: 'com.wooricard.smartapp', appName: '우리WON카드' },
  { packageName: 'nh.smart.nhallonepay', appName: 'NH pay' },
  { packageName: 'kvp.jjy.MispAndroid320', appName: '페이북(BC카드)' }
]

export const DEFAULT_EXPENSE_NOTIFICATION_REGEX = '(승인|결제|출금|취소).*원|원.*(승인|결제|출금|취소)'

function hashToSignedInt53(seed: string): number {
  let h1 = 0xdeadbeef ^ seed.length
  let h2 = 0x41c6ce57 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0)
  return -Math.max(1000000, combined)
}

export interface BuildMacroDroidTemplateOptions {
  webhookUrl: string
  macroName?: string
  description?: string
  apps?: KoreanPayAppOption[]
  textRegex?: string
}

/**
 * Android MacroDroid 원클릭 가져오기용 `.macro` JSON 생성
 * - 트리거: NotificationTrigger (주요 페이/카드사 앱 결제 알림 수신)
 * - 동작: HttpRequestAction (POST application/json → 사용자 개인 GLog 웹훅 URL)
 */
export function buildMacroDroidExpenseTemplate(options: BuildMacroDroidTemplateOptions): Record<string, unknown> {
  const webhookUrl = options.webhookUrl.trim()
  const apps = options.apps && options.apps.length > 0 ? options.apps : KOREAN_PAY_APPS
  const macroName = (options.macroName || 'GLog 결제 알림 자동 전송').trim()
  const description = (
    options.description
    || '삼성월렛·네이버페이·토스·카드사 결제 알림을 GLog 타임라인으로 자동 전송합니다.'
  ).trim()
  const textRegex = options.textRegex || DEFAULT_EXPENSE_NOTIFICATION_REGEX

  const macroGuid = hashToSignedInt53(`glog-macro:${webhookUrl}`)
  const triggerGuid = hashToSignedInt53(`glog-trigger:${webhookUrl}`)
  const actionGuid = hashToSignedInt53(`glog-action:${webhookUrl}`)

  const bodyJson = JSON.stringify({
    appName: '{not_app_name}',
    notificationTitle: '{not_title}',
    notificationBody: '{notification}'
  })

  return {
    macroExportVersion: 1,
    macro: {
      m_GUID: macroGuid,
      m_name: macroName,
      m_enabled: true,
      m_description: description,
      m_category: 'GLog',
      m_isOrCondition: false,
      m_excludeLog: false,
      m_headingColor: 0,
      m_triggerList: [
        {
          m_classType: 'NotificationTrigger',
          m_SIGUID: triggerGuid,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_constraintList: [],
          m_option: 0,
          m_exactMatch: false,
          m_excludes: false,
          m_enableRegex: true,
          m_ignoreCase: true,
          m_supressMultiples: true,
          m_ignoreOngoing: true,
          m_textContent: textRegex,
          m_packageNameList: apps.map(a => a.packageName),
          m_applicationNameList: apps.map(a => a.appName)
        }
      ],
      m_actionList: [
        {
          m_classType: 'HttpRequestAction',
          m_SIGUID: actionGuid,
          m_isDisabled: false,
          m_isOrCondition: false,
          m_constraintList: [],
          requestConfig: {
            requestType: 1,
            urlToOpen: webhookUrl,
            requestTimeOutSeconds: 30,
            contentType: 'application/json',
            contentBodySource: 0,
            contentBodyText: bodyJson,
            allowAnyCertificate: false,
            basicAuthEnabled: false,
            blockNextAction: false,
            followRedirects: true,
            saveReturnCodeToVariable: false,
            saveResponseType: 0,
            headerParams: [],
            queryParams: []
          }
        }
      ],
      m_constraintList: [],
      localVariables: []
    },
    globalVariables: []
  }
}

export function buildMacroDroidFilename(): string {
  return 'glog-pay-push.macro'
}
