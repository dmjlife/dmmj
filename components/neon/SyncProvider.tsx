'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { createRealtimeClient } from '@neon/realtime/client'
import type { RealtimeClient } from '@neon/realtime/client'
import { RealtimeProvider } from '@neon/realtime-react'
import type { VanillaBetterAuthClient } from '@neon/auth'
import { getAuthClient } from '@/lib/client/auth-client'
import { fetchNeonConfig } from '@/lib/client/network'

export type NeonUser = { id: string; email: string | null; name: string | null }
export type NeonConfigState = 'loading' | 'ready' | 'unconfigured'

type NeonContextValue = {
  configState: NeonConfigState
  authClient: VanillaBetterAuthClient | null
  realtimeClient: RealtimeClient | null
  user: NeonUser | null
  refreshSession: () => Promise<void>
}

const NeonContext = createContext<NeonContextValue | null>(null)

export function useNeon(): NeonContextValue {
  const ctx = useContext(NeonContext)
  if (!ctx) throw new Error('useNeon must be used inside <SyncProvider>')
  return ctx
}

/**
 * Loads the branch's public backend endpoints once, builds the auth +
 * realtime clients, and shares the session with the tree. When nothing is
 * configured (`/api/neon-config` empty), everything renders as before and
 * the app stays local-only.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const [configState, setConfigState] = useState<NeonConfigState>('loading')
  const [authClient, setAuthClient] = useState<VanillaBetterAuthClient | null>(null)
  const [realtimeClient, setRealtimeClient] = useState<RealtimeClient | null>(null)
  const [user, setUser] = useState<NeonUser | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const cfg = await fetchNeonConfig()
      if (!cfg) {
        if (!cancelled) setConfigState('unconfigured')
        return
      }
      const client = await getAuthClient()
      if (cancelled) return
      // The auth client is function-like (a proxy), so it MUST be set via an
      // updater — `setAuthClient(client)` would make React CALL it as a state
      // updater and store its promise instead of the client itself.
      setAuthClient(() => client)
      setRealtimeClient((prev) => prev ?? createRealtimeClient({ url: cfg.realtimeUrl }))
      setConfigState('ready')
      await loadSession(client)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function loadSession(client: VanillaBetterAuthClient | null) {
    if (!client) return
    try {
      const { data, error } = await client.getSession()
      if (error) {
        console.warn('[neon] getSession failed', error)
        setUser(null)
        return
      }
      const u = data?.user
      setUser(
        u
          ? { id: u.id, email: (u as { email?: string | null }).email ?? null, name: (u as { name?: string | null }).name ?? null }
          : null,
      )
    } catch {
      setUser(null)
    }
  }

  async function refreshSession() {
    await loadSession(authClient)
  }

  return (
    <NeonContext.Provider
      value={{ configState, authClient, realtimeClient, user, refreshSession }}
    >
      {realtimeClient ? (
        <RealtimeProvider client={realtimeClient}>{children}</RealtimeProvider>
      ) : (
        children
      )}
    </NeonContext.Provider>
  )
}