import 'server-only'
import { functionBaseUrl } from '@neon/env'
import { verifyUserId } from '@/lib/server/auth'
import { missingEnvKeys } from '@/lib/server/env'
import { getDb } from '@/lib/server/db'
import { getFiles } from '@/lib/server/storage'

export const dynamic = 'force-dynamic'

const TIMEOUT_MS = 10_000

type ServiceStatus = { ok: boolean; detail: string }

async function postgres(): Promise<ServiceStatus> {
  try {
    const { rows } = await getDb().query<{ version: string }>('SELECT version()')
    const version = rows[0]?.version?.split(',')[0] ?? 'Postgres'
    return { ok: true, detail: `${version} (workspaces table ensured)` }
  } catch (err) {
    return { ok: false, detail: (err as Error).message }
  }
}

async function auth(request: Request): Promise<ServiceStatus> {
  const userId = await verifyUserId(request)
  return {
    ok: Boolean(userId),
    detail: userId
      ? `Session verified (user ${userId.slice(0, 8)}…)`
      : 'No valid Bearer token on this request (expected while signed out)',
  }
}

async function storage(): Promise<ServiceStatus> {
  try {
    const list = await getFiles().list({ prefix: '' })
    return { ok: true, detail: `uploads bucket reachable (${list.items.length} objects listed)` }
  } catch (err) {
    return { ok: false, detail: (err as Error).message }
  }
}

async function functions(): Promise<ServiceStatus> {
  try {
    const url = `${functionBaseUrl('hello')}/`
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' })
    const text = (await res.text()).slice(0, 120)
    return { ok: res.ok, detail: `hello function → ${res.status} "${text}"` }
  } catch (err) {
    return { ok: false, detail: (err as Error).message }
  }
}

async function aiGateway(): Promise<ServiceStatus> {
  const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL
  const token = process.env.NEON_AI_GATEWAY_TOKEN
  if (!baseUrl || !token) return { ok: false, detail: 'Gateway env vars missing' }
  try {
    const res = await fetch(`${baseUrl}/v1/models`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!res.ok) {
      return { ok: false, detail: `Gateway /v1/models → ${res.status} (add AI Gateway credits)` }
    }
    const catalog = (await res.json().catch(() => null)) as
      | { data?: { id?: string; enabled?: boolean }[] }
      | null
    const all = catalog?.data ?? []
    const enabled = all.filter((m) => m.enabled)
    return {
      ok: enabled.length > 0,
      detail:
        enabled.length > 0
          ? `${enabled.length} models enabled (e.g. ${enabled[0]?.id})`
          : `${all.length} catalog models, 0 enabled — account has no AI Gateway credits yet`,
    }
  } catch (err) {
    return { ok: false, detail: (err as Error).message }
  }
}

function realtime(): ServiceStatus {
  const ok = Boolean(process.env.NEON_REALTIME_URL && process.env.NEON_REALTIME_SECRET)
  return {
    ok,
    detail: ok
      ? 'URL + secret present (the browser subscribes via the live query)'
      : 'NEON_REALTIME_URL / NEON_REALTIME_SECRET missing',
  }
}

/** End-to-end reachability of every wired Neon service on this branch. */
export async function GET(request: Request): Promise<Response> {
  const missing = missingEnvKeys()
  if (missing.length > 0) {
    return Response.json(
      { error: 'NEON_UNCONFIGURED', missing },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    )
  }
  const [pg, au, st, fn, ai] = await Promise.all([
    postgres(),
    auth(request),
    storage(),
    functions(),
    aiGateway(),
  ])
  return Response.json(
    {
      branch: process.env.NEON_BRANCH,
      postgres: pg,
      auth: au,
      storage: st,
      functions: fn,
      aiGateway: ai,
      realtime: realtime(),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}