import { readBodyWith } from '../../utils/validation'
import { kakaoKeyTestSchema } from '#shared/schemas/settings'

export default defineEventHandler(async (event) => {
  const { apiKey } = await readBodyWith(event, kakaoKeyTestSchema)

  if (!apiKey) {
    throw createError({ statusCode: 400, statusMessage: '카카오 REST API 키를 입력해 주세요.' })
  }

  // 서울 시청 좌표로 테스트
  const lat = 37.5665
  const lng = 126.9780

  try {
    const addressUrl = `https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${lng}&y=${lat}&input_coord=WGS84`
    const res = await $fetch<{
      documents?: {
        road_address?: { address_name?: string } | null
        address?: { address_name?: string } | null
      }[]
    }>(addressUrl, {
      headers: {
        Authorization: `KakaoAK ${apiKey}`
      }
    })

    if (res.documents && res.documents.length > 0) {
      const doc = res.documents[0]
      const roadAddr = doc.road_address?.address_name || ''
      const landAddr = doc.address?.address_name || ''
      return {
        success: true,
        message: `카카오 로컬 API 정상 연결 확인! (테스트 주소: ${roadAddr || landAddr})`
      }
    }

    return {
      success: true,
      message: '카카오 API 연결은 성공했으나 주소 데이터를 찾지 못했습니다.'
    }
  } catch (err: unknown) {
    const e = err as { data?: { message?: string }, message?: string, status?: number, statusCode?: number }
    const errorData = e.data || {}
    const msg = errorData.message || e.message || ''

    if (msg.includes('disabled OPEN_MAP_AND_LOCAL service')) {
      return {
        success: false,
        errorType: 'SERVICE_DISABLED',
        message: '카카오 개발자 사이트(developers.kakao.com)에서 [카카오맵] 서비스가 활성화(ON)되지 않았습니다. [제품 설정] > [카카오맵]에서 활성화 스위치를 켜주세요.'
      }
    }

    if (e.status === 401 || e.statusCode === 401 || msg.includes('NotAuthorizedError')) {
      return {
        success: false,
        errorType: 'INVALID_KEY',
        message: '유효하지 않은 REST API 키이거나 권한이 없습니다. 카카오 개발자 콘솔의 [REST API 키]를 복사했는지 확인해 주세요.'
      }
    }

    return {
      success: false,
      errorType: 'API_ERROR',
      message: `카카오 API 호출 실패: ${msg}`
    }
  }
})
