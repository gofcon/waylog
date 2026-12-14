export function getErrorMessage(err: unknown, fallback = '알 수 없는 오류'): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null) {
    const e = err as {
      data?: { statusMessage?: string, message?: string }
      statusMessage?: string
      message?: string
    }
    return e.data?.statusMessage || e.data?.message || e.statusMessage || e.message || fallback
  }
  if (typeof err === 'string' && err) return err
  return fallback
}
