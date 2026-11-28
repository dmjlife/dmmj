import 'server-only'
import { Pool } from 'pg'

/**
 * One pg Pool per server process, created lazily (never at module scope,
 * because `next build` imports this file without runtime secrets).
 *
 * Per the neon-postgres skill: node-postgres (`pg`) is the right driver for a
 * Next.js app (hosted on Node, Vercel Fluid compute); `DATABASE_URL` is the
 * pooled connection string, which is what normal request traffic wants.
 */
let pool: Pool | undefined

export function getDb(): Pool {
  return (pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
  }))
}

// An idle disconnect (e.g. the compute scales to zero) must not crash the app.
export function attachPoolErrorListener(): void {
  getDb().on('error', (err) => console.error('[db] idle client error', err))
}

/**
 * Workspace sync table. Realtime needs a stable replica identity (the PK is
 * enough) and must not have row-level security. The `user_id` is the Managed
 * Better Auth user id (no FK: the app does not manage the `neon_auth`
 * schema).
 */
let schemaPromise: Promise<void> | undefined

export function ensureSchema(): Promise<void> {
  return (schemaPromise ??= (async () => {
    await getDb().query(`
      CREATE TABLE IF NOT EXISTS workspaces (
        user_id text PRIMARY KEY,
        data jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `)
  })())
}