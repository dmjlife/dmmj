'use client'

/**
 * The branch's browser-facing (public) Neon endpoints, served by
 * `/api/neon-config`. Values are non-secret: the Managed Auth URL and the
 * Realtime WebSocket URL are both meant to be reached from browsers.
 */
export type NeonClientConfig = {
  authUrl: string
  realtimeUrl: string
  configured: boolean
}

let cache: Promise<NeonClientConfig | null> | undefined

export function fetchNeonConfig(): Promise<NeonClientConfig | null> {
  return (cache ??= fetch('/api/neon-config', { cache: 'no-store' })
    .then(async (res) => {
      if (!res.ok) return null
      const cfg = (await res.json()) as NeonClientConfig
      return cfg.configured ? cfg : null
    })
    .catch(() => null))
}

/**
 * A Bearer token for the current Managed Auth session, minted on demand for
 * this app's API routes (the routes verify it against the branch JWKS).
 * The @neon/auth client returns the JWT on `data.session.token` (and plain
 * `{ token }` on some versions) and THROWS `AuthApiError` when there is no
 * session — both are handled here.
 */
export async function bearerToken(): Promise<string | null> {
  const { getAuthClient } = await import('@/lib/client/auth-client')
  const authClient = await getAuthClient()
  if (!authClient) return null
  try {
    const { data } = await authClient.token()
    const token =
      (data as { session?: { token?: string } } | undefined)?.session?.token ??
      (data as { token?: string } | undefined)?.token
    return typeof token === 'string' ? token : null
  } catch {
    return null // signed out (the wrapper throws on HTTP errors)
  }
}

/** Fetch with the session Bearer token attached; null when signed out. */
export async function authedFetch(input: string, init: RequestInit = {}): Promise<Response | null> {
  const token = await bearerToken()
  if (!token) return null
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  return fetch(input, { ...init, headers })
}

/** JSON POST with the session Bearer token attached; null when signed out. */
export async function authedJson<T>(input: string, body: unknown): Promise<Response | null> {
  return authedFetch(input, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}