import 'server-only'
import { verifyUserId } from '@/lib/server/auth'
import { parseOutline } from '@/lib/server/brain-dump'
import { getOpenRouter, pickSttModel, pickTextModel } from '@/lib/server/openrouter'

export const dynamic = 'force-dynamic'
// STT upload + transcription plus a structuring chat pass can take a while.
export const maxDuration = 60

const noStore = { 'Cache-Control': 'private, no-store' } as const

const FORMATS = new Set(['webm', 'wav', 'mp3', 'mp4', 'm4a', 'ogg', 'aac', 'flac'])
/** ~4.4 MB of binary audio as base64 (Vercel caps request bodies at 4.5 MB). */
const MAX_BASE64 = 6_000_000
const MAX_TRANSCRIPT = 20_000
const MAX_ITEM_TEXT = 500

/** Escape HTML specials — item text is stored/rendered as HTML by the outliner. */
function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const OUTLINE_SYSTEM = `You turn raw voice-note transcripts into a clean, nested outline for a personal notes app.

Rules:
- Reply ONLY with outline lines. No preamble, no commentary, no code fences.
- Each line: two spaces of indentation per nesting level (max 3 levels), then "- ", then the item.
- Remove filler words (um, uh, you know), stutters and repeated phrases, but keep the speaker's meaning and language.
- Never invent content: no topic headers, titles, or labels the speaker didn't say. Every line must restate something the speaker actually said.
- One idea per line; keep lines short (under ~12 words where possible).
- Nest a detail under its parent item only when the speaker's content naturally nests; otherwise keep items top-level.
- Anything that sounds like a task or next step gets its own line.`.trim()

/**
 * Brain Dump: base64 audio in, structured outline out. Two OpenRouter calls:
 * 1. `POST /audio/transcriptions` — verbatim transcript of the voice note.
 * 2. `POST /chat/completions` — the transcript reorganized into nested items.
 */
export async function POST(request: Request): Promise<Response> {
  const userId = await verifyUserId(request)
  if (!userId) {
    return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401, headers: noStore })
  }

  const body = (await request.json().catch(() => null)) as
    | { audio?: string; format?: string }
    | null
  const audio = (body?.audio ?? '').replace(/^data:audio\/[a-z0-9+.-]+;base64,/i, '').replace(/\s+/g, '')
  const format = (body?.format ?? '').toLowerCase()
  if (!audio || audio.length > MAX_BASE64 || !FORMATS.has(format)) {
    return Response.json({ error: 'INVALID_INPUT' }, { status: 400, headers: noStore })
  }

  const cfg = getOpenRouter()
  if (!cfg) {
    return Response.json(
      {
        error: 'AI_NOT_CONFIGURED',
        detail: 'No OpenRouter key found. Set AI_API_KEY (and optionally AI_API_BASE_URL) in .env.local, then restart the dev server.',
      },
      { status: 503, headers: noStore },
    )
  }

  // ---- 1. transcribe ----
  const sttModel = await pickSttModel(cfg)
  if (!sttModel) {
    return Response.json(
      { error: 'AI_NO_STT_MODEL', detail: 'No speech-to-text model available on this OpenRouter account.' },
      { status: 503, headers: noStore },
    )
  }
  const sttRes = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: sttModel,
      input_audio: { data: audio, format },
      prompt: 'A casual spoken voice note (a "brain dump"). Transcribe it verbatim, preserving the speaker’s language.',
    }),
    cache: 'no-store',
  })
  if (!sttRes.ok) {
    const detail = await sttRes.text().catch(() => '')
    return Response.json(
      { error: 'STT_ERROR', status: sttRes.status, detail: detail.slice(0, 500) },
      { status: 502, headers: noStore },
    )
  }
  const sttJson = (await sttRes.json().catch(() => null)) as { text?: string } | null
  const transcript = (sttJson?.text ?? '').trim()
  if (!transcript) {
    return Response.json(
      { error: 'EMPTY_TRANSCRIPT', detail: 'Nothing audible was recorded — hold the mic and speak, then try again.' },
      { status: 422, headers: noStore },
    )
  }

  // ---- 2. organize into outline items ----
  const textModel = await pickTextModel(cfg)
  if (!textModel) {
    return Response.json(
      { error: 'AI_NO_TEXT_MODEL', detail: 'No chat model available on this OpenRouter account.' },
      { status: 503, headers: noStore },
    )
  }
  const chatRes = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: textModel,
      messages: [
        { role: 'system', content: OUTLINE_SYSTEM },
        { role: 'user', content: `Transcript of my voice note:\n\n${transcript.slice(0, MAX_TRANSCRIPT)}` },
      ],
      max_tokens: 1000,
      temperature: 0.2,
    }),
    cache: 'no-store',
  })
  if (!chatRes.ok) {
    const detail = await chatRes.text().catch(() => '')
    return Response.json(
      { error: 'AI_ERROR', status: chatRes.status, detail: detail.slice(0, 500) },
      { status: 502, headers: noStore },
    )
  }
  const chatJson = (await chatRes.json().catch(() => null)) as
    | { choices?: { message?: { content?: string } }[] }
    | null
  const outline = chatJson?.choices?.[0]?.message?.content?.trim() ?? ''

  let items = parseOutline(outline)
  if (!items.length) {
    // Structuring failed — fall back to the raw transcript as one item.
    items = [{ text: escapeHtml(transcript.slice(0, MAX_ITEM_TEXT)), depth: 0 }]
  }

  return Response.json(
    { transcript: transcript.slice(0, MAX_TRANSCRIPT), items, models: { stt: sttModel, text: textModel } },
    { headers: noStore },
  )
}
