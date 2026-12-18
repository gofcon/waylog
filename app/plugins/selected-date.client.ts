/**
 * URL 쿼리(?date=YYYY-MM-DD, 구간이면 &from=YYYY-MM-DD) 변경 시 공통 선택 날짜(useSelectedDate)를 동기화합니다.
 * - nuxtbase layer의 app.vue를 그대로 유지하기 위해 플러그인으로 분리
 */
export default defineNuxtPlugin(() => {
  const route = useRoute()
  const { setDate, setRange } = useSelectedDate()

  // 값이 바뀔 때만 반영 (같은 ?date= 로 다른 화면에 이동해도 구간 유지)
  watch(
    () => `${route.query.date ?? ''}|${route.query.from ?? ''}`,
    () => {
      const qDate = route.query.date
      const qFrom = route.query.from
      if (typeof qDate !== 'string' || !qDate) return
      if (typeof qFrom === 'string' && qFrom) setRange(qFrom, qDate)
      else setDate(qDate)
    },
    { immediate: true }
  )
})
