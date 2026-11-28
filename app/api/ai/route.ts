import 'server-only'
import { verifyUserId } from '@/lib/server/auth'
import { getEnv } from '@/lib/server/env'

export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'private, no-store' } as const

/** Preferred catalog order for the summarizer — first enabled one wins. */
const MODEL_PREFERENCE = [
  'gpt-5-mini',
  'claude-haiku-4-5',
  'gemini-3-flash',
  'claude-sonnet-4-6',
  'gpt-5',
] as const

let modelCache: { at: number; model: string | null; reason?: string } | undefined

/** Picks an enabled chat model from the gateway's live /v1/models catalog. */
async function pickModel(token: string, baseUrl: string): Promise<string | null> {
  if (modelCache && Date.now() - modelCache.at < 60_000) return modelCache.model
  const res = await fetch(`${baseUrl}/v1/models`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!res.ok) {
    modelCache = { at: Date.now(), model: null, reason: `models endpoint returned ${res.status}` }
    return null
  }
  const catalog = (await res.json().catch(() => null)) as
    | { data?: { id?: string; enabled?: boolean }[] }
    | null
  const enabled = new Set(
    (catalog?.data ?? []).filter((m) => m.enabled).map((m) => m.id),
  )
  const model = MODEL_PREFERENCE.find((id) => enabled.has(id)) ?? [...enabled][0]
  modelCache = { at: Date.now(), model: model ?? null }
  return modelCache.model
}

/**
 * One chat completion through the Neon AI Gateway (OpenAI-compatible
 * `/v1/chat/completions` on the branch gateway host). The gateway needs
 * prepaid AI Gateway credits on the account before any model is served —
 * see https://neon.com/docs/ai-gateway/prepaid-credits.
 */
export async function POST(request: Request): Promise<Response> {
  const userId = await verifyUserId(request)
  if (!userId) {
    return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401, headers: noStore })
  }
  const body = (await request.json().catch(() => null)) as { prompt?: string } | null
  const prompt = body?.prompt?.trim()
  if (!prompt || prompt.length > 60_000) {
    return Response.json({ error: 'INVALID_INPUT' }, { status: 400, headers: noStore })
  }

  const env = getEnv()
  const model = await pickModel(env.aiGateway.token, env.aiGateway.baseUrl)
  if (!model) {
    return Response.json(
      {
        error: 'AI_GATEWAY_NO_MODEL',
        detail:
          modelCache?.reason ??
          'No enabled model on this account. Add a card and AI Gateway credits on the Neon Billing page, then retry.',
      },
      { status: 403, headers: noStore },
    )
  }

  const res = await fetch(`${env.aiGateway.baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.aiGateway.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content:
            'You summarize personal outliner notes. Reply with a tight summary: a few short bullet-style lines, no preamble.',
        },
        { role: 'user', content: prompt },
      ],
      max_tokens: 500,
    }),
    cache: 'no-store',
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    return Response.json(
      { error: 'AI_GATEWAY_ERROR', status: res.status, detail: detail.slice(0, 500) },
      { status: 502, headers: noStore },
    )
  }
  const completion = (await res.json().catch(() => null)) as
    | { choices?: { message?: { content?: string } }[] }
    | null
  const text = completion?.choices?.[0]?.message?.content?.trim() ?? ''
  return Response.json({ model, text }, { headers: noStore })
}