import { drizzle } from 'drizzle-orm/libsql'
import { getRawLibsqlClient } from '../utils/db'

let instance: ReturnType<typeof createInstance> | undefined

function createInstance() {
  return drizzle(getRawLibsqlClient(), { schema })
}

/**
 * nuxtbase 의 useDB() 를 덮어씀: 개인 색 저장 · 개인 조직 생성 등 layer 서버 코드가 앱 DB를 쓰게 함
 * - layer 기본은 Turso 가 없을 때 .data/auth.db 를 열어 앱 DB(data/lifelog.db)와 갈라짐
 * - server/utils 에 두면 layer 것과 이름이 겹쳐 빌드마다 다른 쪽이 선택됨 → nuxt.config 의 nitro.imports 에서 우선순위로 지정
 * - 앱 코드는 getDb() 를 씀
 */
export function useDB() {
  instance ??= createInstance()
  return instance
}
