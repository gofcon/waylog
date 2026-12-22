import { isVercelEnvironment } from './db'

interface VercelRequestContext {
  get?: () => { waitUntil?: (promise: Promise<unknown>) => void } | undefined
}

/**
 * 응답을 먼저 보내고 나머지 작업을 뒤에서 실행
 * - Vercel 은 응답 후 함수를 멈추므로 waitUntil 로 끝날 때까지 유지해야 한다.
 *   Nitro 2 의 event.waitUntil 은 Vercel 에 연결되지 않아 @vercel/functions 와 같은 방식으로 직접 가져온다.
 * - waitUntil 을 쓸 수 없는 Vercel 환경이면 작업이 끊기지 않게 끝날 때까지 기다린다.
 */
export async function runInBackground(label: string, task: () => Promise<unknown>): Promise<void> {
  const promise = task().catch((err: unknown) => {
    console.error(`[${label}] 백그라운드 작업 실패:`, getErrorMessage(err))
  })
  if (!isVercelEnvironment()) return

  const context = (globalThis as Record<symbol, VercelRequestContext | undefined>)[Symbol.for('@vercel/request-context')]?.get?.()
  if (context?.waitUntil) context.waitUntil(promise)
  else await promise
}
