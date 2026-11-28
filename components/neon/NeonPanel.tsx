'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Cloud, X } from 'lucide-react'
import { useNeon } from '@/components/neon/SyncProvider'
import type { WorkspaceSync, SyncStatus } from '@/lib/client/useWorkspaceSync'

const CHIP: Record<SyncStatus, { text: string; dot: string }> = {
  off: { text: 'local only', dot: 'bg-neutral-300' },
  'signed-out': { text: 'sign in', dot: 'bg-neutral-300' },
  syncing: { text: 'syncing…', dot: 'bg-amber-400' },
  live: { text: 'synced', dot: 'bg-emerald-500' },
  error: { text: 'sync error', dot: 'bg-red-500' },
}

/**
 * Header chip + popover: workspace sync status and the account (sign in /
 * sign out). No backend branding or service jargon — it's the user's app.
 */
export function NeonPanel({ sync }: { sync: WorkspaceSync }) {
  const { configState, user, authClient, refreshSession } = useNeon()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  async function signOut() {
    if (!authClient) return
    setBusy(true)
    try {
      await authClient.signOut()
    } catch (err) {
      // A failed server sign-out still clears the local session on refresh.
      console.error('[sync] signOut failed:', err)
    } finally {
      await refreshSession()
      setBusy(false)
    }
  }

  const chip = CHIP[sync.status]

  function syncLine(): string {
    switch (sync.status) {
      case 'live':
        return `Your workspace is synced${
          sync.lastSyncAt ? ` · last save ${new Date(sync.lastSyncAt).toLocaleTimeString()}` : ''
        }.`
      case 'syncing':
        return 'Syncing your workspace…'
      case 'signed-out':
        return 'Not syncing — sign in to keep this workspace on all your devices.'
      case 'error':
        return `Sync problem${sync.detail ? ` — ${sync.detail}` : ''}. Edits still save in this browser.`
      default:
        return 'Saves locally in this browser.'
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-500 transition-colors hover:bg-neutral-200 ${
          sync.status === 'error' ? 'text-red-600' : ''
        }`}
      >
        <Cloud className={`h-3 w-3 ${sync.status === 'error' ? 'text-red-500' : 'text-neutral-400'}`} />
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${chip.dot}`} />
        {chip.text}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onMouseDown={() => setOpen(false)} aria-hidden />
          <div className="fixed right-2 top-12 z-50 w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-neutral-200 bg-white p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold tracking-tight">Sync</p>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="flex h-6 w-6 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-start gap-2 text-xs">
              <span className={`mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${chip.dot}`} />
              <p className="text-neutral-600">{syncLine()}</p>
            </div>

            <div className="mt-3 border-t border-neutral-100 pt-3">
              {configState === 'unconfigured' ? (
                <p className="text-xs text-neutral-400">Accounts aren’t available on this deployment.</p>
              ) : user ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 text-xs">
                    <p className="truncate font-medium text-neutral-700">
                      {user.name || user.email || user.id}
                    </p>
                    {user.email ? <p className="truncate text-neutral-400">{user.email}</p> : null}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void signOut()}
                    className="shrink-0 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-neutral-500">Keep your workspace on all your devices.</p>
                  <div className="flex shrink-0 items-center gap-2 text-xs">
                    <Link
                      href="/auth/sign-in"
                      onClick={() => setOpen(false)}
                      className="font-medium text-neutral-900 underline decoration-neutral-300 hover:text-neutral-700"
                    >
                      Sign in
                    </Link>
                    <Link
                      href="/auth/sign-up"
                      onClick={() => setOpen(false)}
                      className="text-neutral-500 underline decoration-neutral-200 hover:text-neutral-700"
                    >
                      Create account
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}
