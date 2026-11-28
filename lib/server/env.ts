import 'server-only'

/**
 * Neon service env vars, read lazily (never at module scope) so `next build`
 * imports stay safe without runtime secrets. `neon deploy` / `neon env pull`
 * write these into `.env` / `.env.local`.
 */
export type NeonEnv = {
  postgres: { databaseUrl: string; databaseUrlUnpooled: string }
  auth: { baseUrl: string; jwksUrl: string }
  storage: { endpoint: string; region: string; accessKeyId: string; secretAccessKey: string }
  aiGateway: { baseUrl: string; token: string }
  realtime: { url: string; secret: string }
  branch: { id: string; functionHostSuffix: string }
}

function requireEnv(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Missing environment variable ${name}. Run \`neon env pull\` first.`)
  return v
}

export function getEnv(): NeonEnv {
  return {
    postgres: {
      databaseUrl: requireEnv('DATABASE_URL'),
      databaseUrlUnpooled: requireEnv('DATABASE_URL_UNPOOLED'),
    },
    auth: {
      baseUrl: requireEnv('NEON_AUTH_BASE_URL'),
      jwksUrl: requireEnv('NEON_AUTH_JWKS_URL'),
    },
    storage: {
      endpoint: requireEnv('AWS_ENDPOINT_URL_S3'),
      region: requireEnv('AWS_REGION'),
      accessKeyId: requireEnv('AWS_ACCESS_KEY_ID'),
      secretAccessKey: requireEnv('AWS_SECRET_ACCESS_KEY'),
    },
    aiGateway: {
      baseUrl: requireEnv('NEON_AI_GATEWAY_BASE_URL'),
      token: requireEnv('NEON_AI_GATEWAY_TOKEN'),
    },
    realtime: {
      url: requireEnv('NEON_REALTIME_URL'),
      secret: requireEnv('NEON_REALTIME_SECRET'),
    },
    branch: {
      id: requireEnv('NEON_BRANCH_ID'),
      functionHostSuffix: requireEnv('NEON_FUNCTION_HOST_SUFFIX'),
    },
  }
}

/** Which Neon-managed env vars are missing in this process (for status reporting). */
export function missingEnvKeys(): string[] {
  const required = [
    'DATABASE_URL',
    'DATABASE_URL_UNPOOLED',
    'NEON_AUTH_BASE_URL',
    'NEON_AUTH_JWKS_URL',
    'AWS_ENDPOINT_URL_S3',
    'AWS_REGION',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY',
    'NEON_AI_GATEWAY_BASE_URL',
    'NEON_AI_GATEWAY_TOKEN',
    'NEON_REALTIME_URL',
    'NEON_REALTIME_SECRET',
    'NEON_BRANCH_ID',
    'NEON_FUNCTION_HOST_SUFFIX',
  ]
  return required.filter((k) => !process.env[k])
}

/** The database name embedded in the connection string (e.g. `neondb`). */
export function databaseName(): string {
  return new URL(requireEnv('DATABASE_URL')).pathname.slice(1)
}