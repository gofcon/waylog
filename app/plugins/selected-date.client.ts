/**
 * URL 쿼리(?date=YYYY-MM-DD) 변경 시 공통 선택 날짜(useSelectedDate)를 동기화합니다.
 * - nuxtbase layer의 app.vue를 그대로 유지하기 위해 플러그인으로 분리
 */
export default defineNuxtPlugin(() => {
  const route = useRoute();
  const { setDate } = useSelectedDate();

  watch(
    () => route.query.date,
    (qDate) => {
      if (typeof qDate === 'string' && qDate) {
        setDate(qDate);
      }
    },
    { immediate: true }
  );
});
