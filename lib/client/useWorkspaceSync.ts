'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SealedLiveQuery } from '@neon/realtime/client'
import type { LiveQueryState } from '@neon/realtime/client'
import type { WorkspaceRow } from '@/lib/server/realtime'
import { useNeon } from '@/components/neon/SyncProvider'
import { authedFetch } from '@/lib/client/network'
import { readSavedAt, saveWorkspace } from '@/lib/storage'
import type { Workspace } from '@/lib/types'

export type SyncStatus = 'off' | 'signed-out' | 'syncing' | 'live' | 'error'

export type WorkspaceSync = {
  status: SyncStatus
  detail: string | null
  lastSyncAt: number | null
  sealedQuery: SealedLiveQuery<WorkspaceRow> | null
  refreshSealedQuery: () => Promise<SealedLiveQuery<WorkspaceRow>>
  onLiveSnapshot: (row: WorkspaceRow | null, status: LiveQueryState['status']) => void
}

const PUSH_DEBOUNCE_MS = 800

/**
 * Local-first workspace sync against the branch's Lakebase Postgres:
 *
 * - On first sign-in the server row and the local copy are reconciled
 *   last-write-wins (`dmmj.savedAt` tracks the local copy's age).
 * - Local edits are pushed (debounced) with `PUT /api/workspace`.
 * - A Realtime live query on the workspace row adopts changes made on
 *   other devices whenever the server row is newer than anything local.
 *
 * All of it is skipped when Neon is unconfigured or the user is signed out —
 * the app keeps working as a plain localStorage outliner.
 */
export function useWorkspaceSync(
  ws: Workspace | null,
  setWs: (ws: Workspace | null) => void,
): WorkspaceSync {
  const { configState, user, refreshSession } = useNeon()
  const [status, setStatus] = useState<SyncStatus>('off')
  const [detail, setDetail] = useState<string | null>(null)
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null)
  const [sealedQuery, setSealedQuery] = useState<SealedLiveQuery<WorkspaceRow> | null>(null)

  const wsRef = useRef(ws)
  wsRef.current = ws
  const lastSyncMs = useRef(-1)
  const lastSyncedJson = useRef<string | null>(null)
  const initializedFor = useRef<string | null>(null)

  useEffect(() => {
    setStatus(
      configState === 'unconfigured'
        ? 'off'
        : user
          ? status === 'error'
            ? 'error'
            : 'syncing'
          : 'signed-out',
    )
    if (!user) {
      setSealedQuery(null)
      initializedFor.current = null
      lastSyncMs.current = -1
      lastSyncedJson.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configState, user?.id])

  // ---- first load for a session: reconcile server vs local ----
  useEffect(() => {
    if (!ws || !user) return
    if (initializedFor.current === user.id) return
    initializedFor.current = user.id
    let cancelled = false
    void (async () => {
      let res: Response | null = null
      try {
        res = await authedFetch('/api/workspace')
      } catch (err) {
        setStatus('error')
        setDetail(`workspace load failed (${(err as Error).message})`)
        return
      }
      if (!res || !res.ok) {
        if (res?.status === 401) {
          await refreshSession()
          initializedFor.current = null
        } else if (res) {
          setStatus('error')
          setDetail(`workspace load failed (${res.status})`)
        }
        return
      }
      const { workspace, updatedAt } = (await res.json()) as {
        workspace: Workspace | null
        updatedAt: string | null
      }
      if (cancelled) return
      const serverMs = updatedAt ? Date.parse(updatedAt) : 0
      lastSyncMs.current = serverMs
      setLastSyncAt(serverMs || null)
      if (workspace) {
        const serverJson = JSON.stringify(workspace)
        lastSyncedJson.current = serverJson
        const localMs = readSavedAt()
        if (serverJson !== JSON.stringify(wsRef.current) && serverMs > localMs) {
          // Server is strictly newer than any local edit → adopt it.
          setWs(workspace)
          saveWorkspace(workspace)
          setDetail(null)
        }
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws !== null, user?.id])

  // ---- debounced push of local edits ----
  useEffect(() => {
    if (!ws || !user) return
    const t = setTimeout(() => {
      void (async () => {
        const json = JSON.stringify(wsRef.current)
        if (!wsRef.current || json === lastSyncedJson.current) return
        let res: Response | null = null
        try {
          res = await authedFetch('/api/workspace', {
            method: 'PUT',
            body: JSON.stringify({ workspace: wsRef.current }),
          })
        } catch {
          return // network hiccup — the next change (or retry) picks it up
        }
        if (!res) return
        if (res.status === 401) {
          setStatus('error')
          setDetail('Session expired — sign in again to resume sync.')
          await refreshSession()
          return
        }
        if (!res.ok) {
          setStatus('error')
          setDetail(`workspace save failed (${res.status})`)
          return
        }
        const { updatedAt } = (await res.json()) as { updatedAt: string }
        lastSyncMs.current = Date.parse(updatedAt)
        lastSyncedJson.current = json
        setLastSyncAt(lastSyncMs.current)
        setDetail(null)
        setStatus((s) => (s === 'error' ? 'syncing' : s))
      })()
    }, PUSH_DEBOUNCE_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws, user?.id])

  // ---- sealed live query per session ----
  useEffect(() => {
    if (!user) return
    let cancelled = false
    void (async () => {
      try {
        const res = await authedFetch('/api/workspace/live', { method: 'POST' })
        if (!res?.ok) return
        const q = (await res.json()) as SealedLiveQuery<WorkspaceRow>
        if (!cancelled) setSealedQuery(q)
      } catch {
        // sealed queries renew through refreshQuery; a failed first seal just
        // means live updates start on the next successful attempt
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  const refreshSealedQuery = useCallback(async () => {
    const res = await authedFetch('/api/workspace/live', { method: 'POST' })
    if (!res?.ok) throw new Error(`Could not renew the workspace query (${res?.status})`)
    return (await res.json()) as SealedLiveQuery<WorkspaceRow>
  }, [])

  // ---- live changes from other devices ----
  const onLiveSnapshot = useCallback(
    (row: WorkspaceRow | null, liveStatus: LiveQueryState['status']) => {
      if (liveStatus === 'error') {
        setStatus('error')
        setDetail('Live updates stopped — edits still sync on save.')
        return
      }
      if (liveStatus === 'connecting' || liveStatus === 'closed') {
        setStatus((s) => (s === 'error' ? s : 'syncing'))
        return
      }
      setStatus((s) => (s === 'error' ? s : 'live'))
      if (!row) return
      const ts = row.updated_at.getTime()
      const json = JSON.stringify(row.data)
      if (json === lastSyncedJson.current) {
        lastSyncMs.current = Math.max(lastSyncMs.current, ts)
        return
      }
      if (json === JSON.stringify(wsRef.current)) {
        lastSyncMs.current = ts
        lastSyncedJson.current = json
        setLastSyncAt(ts)
        return
      }
      if (ts > lastSyncMs.current) {
        // Another device committed a newer workspace → adopt it.
        lastSyncMs.current = ts
        lastSyncedJson.current = json
        setLastSyncAt(ts)
        setWs(row.data)
        saveWorkspace(row.data)
        setDetail(null)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  return { status, detail, lastSyncAt, sealedQuery, refreshSealedQuery, onLiveSnapshot }
}
