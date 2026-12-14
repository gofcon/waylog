export default defineEventHandler(() => {
  const isGoogleConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID
    && process.env.GOOGLE_CLIENT_ID.trim().length > 0
    && process.env.GOOGLE_CLIENT_SECRET
    && process.env.GOOGLE_CLIENT_SECRET.trim().length > 0
  )

  const baseUrl
    = process.env.BETTER_AUTH_URL?.trim()
      || (process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}` : '')
      || (process.env.VERCEL_URL?.trim() ? `https://${process.env.VERCEL_URL.trim()}` : '')
      || 'http://localhost:3000'

  return {
    isGoogleConfigured,
    redirectUri: `${baseUrl.replace(/\/+$/, '')}/api/auth/callback/google`
  }
})
