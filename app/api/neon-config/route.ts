export const dynamic = 'force-dynamic'

/**
 * The browser-facing (public, non-secret) endpoints of the branch's Neon
 * services. The auth URL and Realtime WebSocket URL are meant to be reached
 * from browsers; secrets (`DATABASE_URL`, `NEON_REALTIME_SECRET`, AWS keys,
 * gateway token) never appear here.
 */
export async function GET(): Promise<Response> {
  const authUrl = process.env.NEON_AUTH_BASE_URL ?? null
  const realtimeUrl = process.env.NEON_REALTIME_URL ?? null
  return Response.json(
    {
      authUrl,
      realtimeUrl,
      configured: Boolean(authUrl && realtimeUrl),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}