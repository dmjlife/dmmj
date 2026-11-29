import 'server-only'

/**
 * OpenRouter (openrouter.ai) access for the app's own AI features. The key
 * lives in .env.local as AI_API_KEY (optionally AI_API_BASE_URL to override
 * the default host). Kept separate from the Neon AI Gateway env on purpose:
 * Brain Dump runs speech-to-text plus a structuring chat completion through
 * OpenRouter, while /api/ai still uses the branch gateway.
 */
const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1'

export type OpenRouterConfig = { baseUrl: string; apiKey: string }

/** The OpenRouter credentials, or null when no key is configured. */
export function getOpenRouter(): OpenRouterConfig | null {
  const apiKey = process.env.AI_API_KEY ?? process.env.OPENROUTER_API_KEY
  if (!apiKey) return null
  const baseUrl = (process.env.AI_API_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, '')
  return { baseUrl, apiKey }
}

type CatalogModel = {
  id: string
  architecture?: { input_modalities?: string[]; output_modalities?: string[] }
}

/** Preferred speech-to-text models — the first one present in the catalog wins. */
const STT_PREFERENCE = [
  'openai/gpt-4o-mini-transcribe',
  'openai/whisper-large-v3-turbo',
  'openai/whisper-large-v3',
  'openai/gpt-4o-transcribe',
  'google/gemini-3.5-transcribe',
  'openai/whisper-1',
] as const

/** Preferred chat models for the outline-structuring pass. */
const TEXT_PREFERENCE = [
  'openai/gpt-5-mini',
  'google/gemini-2.5-flash',
  'openai/gpt-4o-mini',
  'google/gemini-2.5-flash-lite',
  'openai/gpt-4.1-mini',
] as const

let sttCache: { at: number; model: string | null } | undefined
let textCache: { at: number; model: string | null } | undefined

async function fetchCatalog(cfg: OpenRouterConfig, query = ''): Promise<CatalogModel[] | null> {
  try {
    const res = await fetch(`${cfg.baseUrl}/models${query}`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      cache: 'no-store',
    })
    if (!res.ok) return null
    const body = (await res.json().catch(() => null)) as { data?: CatalogModel[] } | null
    return body?.data ?? null
  } catch {
    return null
  }
}

function pickFrom(catalog: CatalogModel[] | null, preference: readonly string[]): string | null {
  if (!catalog) return null
  const ids = new Set(catalog.map((m) => m.id))
  return preference.find((id) => ids.has(id)) ?? null
}

/** An STT model id from the live `/models?output_modalities=transcription` catalog (cached 60s). */
export async function pickSttModel(cfg: OpenRouterConfig): Promise<string | null> {
  if (sttCache && Date.now() - sttCache.at < 60_000) return sttCache.model
  sttCache = { at: Date.now(), model: pickFrom(await fetchCatalog(cfg, '?output_modalities=transcription'), STT_PREFERENCE) }
  return sttCache.model
}

/** A chat model id from the live `/models` catalog (cached 60s). */
export async function pickTextModel(cfg: OpenRouterConfig): Promise<string | null> {
  if (textCache && Date.now() - textCache.at < 60_000) return textCache.model
  textCache = { at: Date.now(), model: pickFrom(await fetchCatalog(cfg), TEXT_PREFERENCE) }
  return textCache.model
}
