/**
 * End-to-end proof that every wired Neon service works against the linked
 * branch (production). Run: `node scripts/neon-e2e.mjs`
 *
 * It starts the production server (`next start`, port 3100), then:
 *  1. Auth      — signs a user up on Managed Better Auth, mints a JWT
 *  2. Postgres  — workspace PUT/GET through the app's routes
 *  3. Realtime  — a direct live-query subscription sees the PUT land
 *  4. Storage   — image upload via the app route + anonymous public read
 *  5. Functions — calls the deployed `hello` function URL
 *  6. AI Gateway— chat-completion through /api/ai (expects the account's
 *                 no-credits state to surface cleanly)
 *
 * Secrets are read from `.env.local` and never printed.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'

const ROOT = resolvePath(import.meta.dirname, '..')
const env = parseEnvFile(`${ROOT}/.env.local`)

const PORT = env.E2E_PORT ?? '3100'
// E2E_BASE points the suite at a deployed instance instead of booting a
// local `next start` (e.g. `E2E_BASE=https://dmmj.vercel.app node scripts/neon-e2e.mjs`)
const EXTERNAL_BASE = process.env.E2E_BASE ?? env.E2E_BASE ?? null
const BASE = EXTERNAL_BASE ?? `http://localhost:${PORT}`
// Managed Auth requires a browser Origin — it must be a trusted domain. Default
// to the base URL's origin, falling back to the local dev origin.
const ORIGIN = EXTERNAL_BASE ? new URL(EXTERNAL_BASE).origin : 'http://localhost:3000'
const AUTH = env.NEON_AUTH_BASE_URL

const required = ['NEON_AUTH_BASE_URL', 'DATABASE_URL', 'NEON_REALTIME_URL', 'NEON_REALTIME_SECRET', 'NEON_AI_GATEWAY_BASE_URL', 'NEON_AI_GATEWAY_TOKEN']
for (const k of required) {
  if (!env[k]) {
    console.error(`✗ missing ${k} in .env.local — run \`neon env pull\` first`)
    process.exit(1)
  }
}

const results = []
function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  // ---- 0. boot the production server (skipped when E2E_BASE is set) ----
  let child = null
  const log = []
  if (!EXTERNAL_BASE) {
    child = spawn(
      process.execPath,
      [`${ROOT}/node_modules/next/dist/bin/next`, 'start'],
      {
        cwd: ROOT,
        env: { ...process.env, PORT },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    child.stdout.on('data', (d) => log.push(String(d)))
    child.stderr.on('data', (d) => log.push(String(d)))
  }
  const stopServer = () => {
    if (!child) return
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } else {
      child.kill('SIGKILL')
    }
  }

  try {
    const ready = await waitReady(`${BASE}/api/neon-config`, 60_000)
    if (!ready) throw new Error(`server did not come up; log:\n${log.join('').slice(-2000)}`)
    console.log(`• e2e target ready: ${BASE}\n`)

    // ---- status snapshot (all services) ---------------------------------
    const status = await (await fetch(`${BASE}/api/neon-status`)).json()
    record('status: postgres reachable', status.postgres?.ok, status.postgres?.detail)
    record('status: auth configured', Boolean(status.auth), status.auth?.detail)
    record('status: object storage reachable', status.storage?.ok, status.storage?.detail)
    record('status: hello function reachable', status.functions?.ok, status.functions?.detail)
    record('status: realtime configured', status.realtime?.ok, status.realtime?.detail)
    // The gateway is reachable once env vars exist; whether any model is
    // *served* depends on the account's AI Gateway credits.
    record(
      'status: ai gateway reachable',
      Boolean(status.aiGateway),
      status.aiGateway?.detail,
    )

    // ---- 1. auth: sign up + token ----------------------------------------
    const email = `dmmj-e2e-${Date.now()}@example.com`
    const password = 'correct horse battery staple'
    const browserHeaders = {
      'Content-Type': 'application/json',
      // Managed Auth requires a browser Origin (it must be a trusted domain)
      Origin: ORIGIN,
    }
    let cookie = ''
    let authJson = null
    try {
      const res = await fetch(`${AUTH}/sign-up/email`, {
        method: 'POST',
        headers: browserHeaders,
        body: JSON.stringify({ email, password, name: 'DMMJ E2E' }),
      })
      authJson = await res.json().catch(() => null)
      cookie = pickCookie(res)
    } catch {
      // rerun: sign in instead
      const res = await fetch(`${AUTH}/sign-in/email`, {
        method: 'POST',
        headers: browserHeaders,
        body: JSON.stringify({ email, password }),
      })
      authJson = await res.json().catch(() => null)
      cookie = pickCookie(res)
    }
    const tokenRes = await fetch(`${AUTH}/token`, {
      method: 'GET',
      headers: { ...browserHeaders, Cookie: cookie },
    })
    const token = (await tokenRes.json().catch(() => null))?.token
    record('auth: sign-up + JWT minted', Boolean(token), `created ${authJson?.user?.email ?? email}`)

    const anon = await fetch(`${BASE}/api/workspace`)
    record('auth: unauthenticated workspace read → 401', anon.status === 401, `status ${anon.status}`)

    const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    // ---- 2. postgres: workspace PUT/GET ----------------------------------
    const ws1 = {
      tree: [
        {
          kind: 'doc',
          id: 'e2e-doc',
          zoomId: null,
          root: { id: 'e2e-root', text: 'Hello from the e2e run', children: [] },
        },
      ],
      activeDocId: 'e2e-doc',
    }
    const put1 = await fetch(`${BASE}/api/workspace`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ workspace: ws1 }),
    })
    const put1Body = await put1.json()
    record('postgres: workspace PUT', put1.ok && Boolean(put1Body.txid), `txid ${put1Body.txid}, updatedAt ${put1Body.updatedAt}`)

    const got = await (await fetch(`${BASE}/api/workspace`, { headers: authHeaders })).json()
    record(
      'postgres: workspace GET round-trips',
      got.workspace?.tree?.[0]?.root?.text === 'Hello from the e2e run',
      `text: ${got.workspace?.tree?.[0]?.root?.text}`,
    )

    // ---- 3. realtime: live subscription sees the next PUT ----------------
    const db = new URL(env.DATABASE_URL).pathname.slice(1)
    const { createRealtime, rawSql } = await import('@neon/realtime/server')
    const rt = createRealtime({ url: env.NEON_REALTIME_URL, secret: env.NEON_REALTIME_SECRET, db })
    const me = await whoami(authHeaders)
    const sub = await rt.subscribe(
      rawSql(`SELECT user_id, data, updated_at FROM workspaces WHERE user_id = $1`, [me.userId]),
    )
    // The initial result of a direct subscription arrives asynchronously.
    await waitFor(() => (sub.getSnapshot()?.data?.length ?? 0) > 0, 15_000)
    const initial = sub.getSnapshot()
    record(
      'realtime: initial snapshot',
      Array.isArray(initial?.data) && initial.data[0]?.data?.tree?.[0]?.root?.text === 'Hello from the e2e run',
      `${initial?.data?.length ?? 0} row(s)`,
    )

    let liveSeen = null
    sub.onUpdate((u) => {
      if (u.type === 'rows') liveSeen = u.rows.map((r) => r.row.data.tree?.[0]?.root?.text)
      if (u.type === 'changes') {
        for (const c of u.changes) if (c.type === 'upsert') liveSeen = [c.row.data.tree?.[0]?.root?.text]
      }
    })
    const ws2 = {
      tree: [
        {
          kind: 'doc',
          id: 'e2e-doc',
          zoomId: null,
          root: { id: 'e2e-root', text: 'Changed by the realtime test', children: [] },
        },
      ],
      activeDocId: 'e2e-doc',
    }
    await fetch(`${BASE}/api/workspace`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ workspace: ws2 }),
    })
    const changed = await waitFor(() => liveSeen?.[0] === 'Changed by the realtime test', 20_000)
    record('realtime: live update on PUT', changed, `stream delivered: ${JSON.stringify(liveSeen)}`)
    sub.unsubscribe?.()
    rt.close?.()

    // ---- 4. object storage: upload + public read -------------------------
    const jpeg = Buffer.from(
      '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDIzNP/AABEIAAEAAQMBIgACEQEDEQH/xAAfAAABBQEBAQEBAQAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBQUCBQUBAQQEAgMAAAERICEEEhMHFCIxUWFxgQYTQjJCRKBobHRCSSU0Jy8TNDktPin/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAQADAAAAAAAAAAAAAAAAAAET/9oADAMBAAIRAxEAPwCdABmOf//Z',
      'base64',
    )
    const form = new FormData()
    form.append('file', new Blob([jpeg], { type: 'image/jpeg' }), 'e2e.jpg')
    const up = await fetch(`${BASE}/api/uploads`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    })
    const upBody = await up.json()
    record('storage: image upload', up.ok && Boolean(upBody.url), `key ${upBody.key}`)
    const publicGet = await fetch(upBody.url)
    const publicBytes = Buffer.from(await publicGet.arrayBuffer())
    record(
      'storage: anonymous public read',
      publicGet.ok && publicBytes.equals(jpeg),
      `status ${publicGet.status}, ${publicBytes.length} bytes, content-type ${publicGet.headers.get('content-type')}`,
    )

    // ---- 5. functions: hello ----------------------------------------------
    const helloUrl = `https://${env.NEON_BRANCH_ID}-hello${env.NEON_FUNCTION_HOST_SUFFIX}`
    const hello = await fetch(`${helloUrl}/`)
    const helloText = await hello.text()
    record('functions: hello responds', hello.ok && helloText.includes('Neon Functions'), `→ ${helloText.slice(0, 60)}`)

    // ---- 6. ai gateway ------------------------------------------------------
    const models = await fetch(`${env.NEON_AI_GATEWAY_BASE_URL}/v1/models`, {
      headers: { Authorization: `Bearer ${env.NEON_AI_GATEWAY_TOKEN}` },
    })
    const modelsBody = await models.json().catch(() => null)
    const enabled = modelsBody?.data?.filter((m) => m.enabled) ?? []
    const ai = await fetch(`${BASE}/api/ai`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ prompt: 'Say hi in five words.' }),
    })
    const aiBody = await ai.json().catch(() => null)
    if (ai.ok) {
      record('ai gateway: chat completion', true, `model ${aiBody?.model}: ${String(aiBody?.text).slice(0, 80)}`)
    } else {
      record(
        'ai gateway: request + no-credits handling',
        ai.status === 403 && aiBody?.error === 'AI_GATEWAY_NO_MODEL',
        `/v1/models: ${modelsBody?.data?.length ?? 0} catalog models, ${enabled.length} enabled; /api/ai → ${ai.status} ${aiBody?.error} (${aiBody?.detail ?? ''})`,
      )
    }
  } finally {
    stopServer()
  }

  console.log('')
  const failed = results.filter((r) => !r.ok)
  console.log(`—— ${results.length - failed.length}/${results.length} checks passed ——`)
  if (failed.length) process.exitCode = 1
  // The direct realtime subscription can outlive its close(); don't hang.
  setTimeout(() => process.exit(process.exitCode ?? 0), 500).unref?.()
}

function parseEnvFile(path) {
  const out = {}
  let text = ''
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return out
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!m) continue
    let v = m[2]
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1)
    out[m[1]] = v
  }
  return out
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => null)
  return { res, json }
}

function pickCookie(res) {
  const set = res.headers.getSetCookie?.() ?? [res.headers.get('set-cookie')].filter(Boolean)
  return set.map((c) => c.split(';')[0]).join('; ')
}

/** Who am I (user id) per the app's own JWT verification. */
async function whoami(authHeaders) {
  const res = await fetch(`${BASE}/api/workspace`, { headers: authHeaders })
  // Fall back to the token's `sub` claim:
  const token = authHeaders.Authorization.slice('Bearer '.length)
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
  const userId = payload.sub ?? res.headers.get('x-user-id')
  return { userId, status: res.status }
}

async function waitReady(url, timeoutMs) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return true
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

function waitFor(pred, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now()
    const timer = setInterval(() => {
      if (pred()) return resolve(true)
      if (Date.now() - start > timeoutMs) {
        clearInterval(timer)
        resolve(false)
      }
    }, 200)
  })
}

main().catch((err) => {
  console.error('\n✗ e2e run crashed:', err?.message ?? err)
  process.exitCode = 1
})