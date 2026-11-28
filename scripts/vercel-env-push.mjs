/**
 * Push the project's Neon-managed env vars (from `.env.local`) to the linked
 * Vercel project, for the production + preview environments. Values are
 * piped over stdin and never printed. Run: `node scripts/vercel-env-push.mjs`
 *
 * Only the keys Neon manages (`neon env pull`) are pushed — anything else in
 * `.env.local` (other projects' credentials) is left untouched.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'

const ROOT = resolvePath(import.meta.dirname, '..')
const VERCEL = resolvePath(
  process.env.APPDATA ?? '',
  'npm/node_modules/vercel/dist/vc.js',
)

/** Exactly what `neon env pull` writes for the services declared in neon.ts. */
const NEON_KEYS = [
  'DATABASE_URL',
  'DATABASE_URL_UNPOOLED',
  'NEON_BRANCH',
  'NEON_BRANCH_ID',
  'NEON_FUNCTION_HOST_SUFFIX',
  'NEON_AUTH_BASE_URL',
  'NEON_AUTH_JWKS_URL',
  'NEON_REALTIME_URL',
  'NEON_REALTIME_SECRET',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_ENDPOINT_URL_S3',
  'AWS_REGION',
  'NEON_AI_GATEWAY_TOKEN',
  'NEON_AI_GATEWAY_BASE_URL',
]

const TARGETS = ['production', 'preview']

function parseEnvFile(path) {
  const out = {}
  let text = ''
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return out
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (!m) continue
    let v = m[2]
    if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) v = v.slice(1, -1)
    out[m[1]] = v
  }
  return out
}

const env = parseEnvFile(`${ROOT}/.env.local`)

let ok = 0
let failed = 0
for (const key of NEON_KEYS) {
  const value = env[key]
  if (!value) {
    console.log(`SKIP  ${key} (not present in .env.local)`)
    failed++
    continue
  }
  const res = spawnSync(
    process.execPath,
    [VERCEL, 'env', 'add', key, ...TARGETS.map((t) => ['-e', t]).flat(), '--sensitive', '--force'],
    { input: value, encoding: 'utf8', cwd: ROOT },
  )
  // Only report status — never the value or the CLI's echoed output.
  if (res.status === 0) {
    console.log(`added ${key} → ${TARGETS.join(', ')}`)
    ok++
  } else {
    failed++
    console.log(`FAILED ${key} (exit ${res.status})`)
    const err = String(res.stderr ?? '').slice(0, 300)
    if (err && !err.includes(value)) console.log(`  ${err.trim()}`)
  }
}

console.log(`—— ${ok} pushed, ${failed} skipped/failed ——`)
process.exit(failed > 0 ? 1 : 0)