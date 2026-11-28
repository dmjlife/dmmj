import 'server-only'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { getEnv } from './env'

/**
 * Verifies Managed Better Auth JWTs ("Authorization: Bearer …") against the
 * branch's JWKS. The app runs on Next 15, and `@neon/auth`'s Next
 * integration (`@neon/auth/next/server`) requires Next >= 16, so — following
 * the neon-auth / neon-realtime guides — the browser client talks to Managed
 * Auth directly and this server verifies the JWT it sends. (The audience
 * equals the issuer, as in the Realtime guides' `verifyUserId` helper.)
 */
const issuerAudience = (): string => new URL(getEnv().auth.baseUrl).origin

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined

export function getJwks() {
  return (jwks ??= createRemoteJWKSet(new URL(getEnv().auth.jwksUrl)))
}

/** The verified user id from a request's Bearer token, or null. */
export async function verifyUserId(request: Request): Promise<string | null> {
  const header = request.headers.get('Authorization')
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined
  if (!token) return null
  try {
    const origin = issuerAudience()
    const { payload } = await jwtVerify(token, getJwks(), { issuer: origin, audience: origin })
    return typeof payload.sub === 'string' ? payload.sub : null
  } catch {
    return null
  }
}

/** Throws a 401 Response when the request carries no valid session token. */
export async function requireUserId(request: Request): Promise<string> {
  const userId = await verifyUserId(request)
  if (!userId) throw Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 })
  return userId
}