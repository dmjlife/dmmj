import 'server-only'
import { verifyUserId } from '@/lib/server/auth'
import { sealWorkspace } from '@/lib/server/realtime'
import type { WorkspaceRow } from '@/lib/server/realtime'

export const dynamic = 'force-dynamic'

function noStore(): Record<string, string> {
  return { 'Cache-Control': 'private, no-store' }
}

/**
 * Seals the live workspace query for the signed-in user. Renewal is a read,
 * so it is a Route Handler (server actions run one at a time). The response
 * is a bearer capability: never cached.
 */
export async function POST(request: Request): Promise<Response> {
  const userId = await verifyUserId(request)
  if (!userId) {
    return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401, headers: noStore() })
  }
  try {
    const sealed = await sealWorkspace(userId)
    return Response.json(sealed, { headers: noStore() })
  } catch (err) {
    console.error('[workspace/live] seal failed', err)
    return Response.json({ error: 'SEAL_FAILED' }, { status: 500, headers: noStore() })
  }
}

// Re-exported for client-side row typing (type only — erased at build).
export type { WorkspaceRow }