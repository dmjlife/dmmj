'use client'

import { createAuthClient } from '@neon/auth'
import type { VanillaBetterAuthClient } from '@neon/auth'
import { fetchNeonConfig } from './network'

/**
 * The Managed Better Auth browser client (the `@neon/auth` wrapper: fixed
 * plugin set, Neon OAuth verifier / iframe popup / JWT handling). The app is
 * on Next 15, so the `@neon/auth/next` integration (Next >= 16) is not used;
 * the client talks to the branch Auth URL directly and its JWT signs this
 * app's API requests.
 */
let clientPromise: Promise<VanillaBetterAuthClient | null> | undefined

export async function getAuthClient(): Promise<VanillaBetterAuthClient | null> {
  return (clientPromise ??= fetchNeonConfig().then((cfg) => {
    if (!cfg?.authUrl) return null
    const created = createAuthClient(cfg.authUrl)
    return created as unknown as VanillaBetterAuthClient
  }))
}