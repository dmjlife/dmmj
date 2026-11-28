import 'server-only'
import { verifyUserId } from '@/lib/server/auth'
import { ensureSchema, getDb } from '@/lib/server/db'
import type { Workspace } from '@/lib/types'

export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'private, no-store' } as const

/** A raw workspace envelope as stored in the `workspaces` table. */
type WorkspaceDbRow = { data: Workspace; updated_at: Date }

/** Server workspace for the signed-in user (or null before the first save). */
export async function GET(request: Request): Promise<Response> {
  const userId = await verifyUserId(request)
  if (!userId) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401, headers: noStore })
  await ensureSchema()
  const { rows } = await getDb().query<WorkspaceDbRow>(
    'SELECT data, updated_at FROM workspaces WHERE user_id = $1',
    [userId],
  )
  const row = rows[0]
  return Response.json(
    { workspace: row?.data ?? null, updatedAt: row ? new Date(row.updated_at).toISOString() : null },
    { headers: noStore },
  )
}

/**
 * Upsert the workspace (last write wins; the client compares `updatedAt`
 * against its own last sync before adopting a live change). Returns the
 * write's txid so the client can `awaitTxId()` until the live stream has
 * applied its own write.
 */
export async function PUT(request: Request): Promise<Response> {
  const userId = await verifyUserId(request)
  if (!userId) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401, headers: noStore })
  const body = (await request.json().catch(() => null)) as { workspace?: Workspace } | null
  if (!body?.workspace || !Array.isArray(body.workspace.tree)) {
    return Response.json({ error: 'INVALID_INPUT' }, { status: 400, headers: noStore })
  }
  await ensureSchema()
  const { rows } = await getDb().query<{ updated_at: Date; txid: string }>(
    `INSERT INTO workspaces (user_id, data) VALUES ($1, $2::jsonb)
     ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = now()
     RETURNING updated_at, pg_current_xact_id()::text AS txid`,
    [userId, JSON.stringify(body.workspace)],
  )
  const row = rows[0]
  return Response.json(
    {
      updatedAt: row ? new Date(row.updated_at).toISOString() : null,
      txid: row?.txid ?? null,
    },
    { headers: noStore },
  )
}