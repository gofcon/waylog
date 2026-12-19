/**
 * 사용자(u) 개인 색 → 없으면 기기(d) 색. user u · user_devices d 를 조인한 SQL 에서 사용
 * - 개인 색 규칙(resolvePersonalColor · DEFAULT_PERSONAL_COLOR)은 nuxtbase shared/utils
 */
export const PERSONAL_COLOR_SQL = `COALESCE(NULLIF(TRIM(u.color), ''), d.color)`
