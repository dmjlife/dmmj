import 'server-only'
import { createRealtime, rawSql } from '@neon/realtime/server'
import { ensureSchema } from './db'
import { databaseName, getEnv } from './env'
import type { Workspace } from '../types'

/**
 * The workspace row a live query streams: one per Managed Auth user.
 * `data` is the workspace JSON, `updated_at` drives last-write-wins sync.
 */
export type WorkspaceRow = {
  user_id: string
  data: Workspace
  updated_at: Date
}

// Raw-SQL server (no ORM adapter): whatever createRealtime returns.
type RawRealtimeServer = ReturnType<typeof createRealtime>

let realtime: RawRealtimeServer | undefined

export function getRealtime(): RawRealtimeServer {
  return (realtime ??= createRealtime({
    secret: getEnv().realtime.secret,
    db: databaseName(),
    debugMode: process.env.NODE_ENV === 'development',
  }))
}

/**
 * The live workspace query. `userId` comes from the verified session only —
 * it is sealed into the query so the browser can neither read nor change it.
 * The same query object is used for the initial seal and every renewal, so
 * their fingerprints match.
 */
export function workspaceQuery(userId: string) {
  return rawSql<WorkspaceRow>(
    `SELECT user_id, data, updated_at FROM workspaces WHERE user_id = $1`,
    [userId],
  )
}

export async function sealWorkspace(userId: string) {
  await ensureSchema()
  return getRealtime().seal({ query: workspaceQuery(userId) })
}