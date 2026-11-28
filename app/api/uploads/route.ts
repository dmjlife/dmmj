import 'server-only'
import { verifyUserId } from '@/lib/server/auth'
import { getFiles, publicUrl } from '@/lib/server/storage'

export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'private, no-store' } as const

const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
}

/**
 * Uploads one image to the branch's `uploads` bucket (public_read), scoped
 * under the signed-in user's id. Returns the key plus the object's public
 * URL, which the client stores in the workspace JSON (`image.src`) — so the
 * same image renders on every signed-in device.
 */
export async function POST(request: Request): Promise<Response> {
  const userId = await verifyUserId(request)
  if (!userId) {
    return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401, headers: noStore })
  }

  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) {
    return Response.json({ error: 'INVALID_INPUT' }, { status: 400, headers: noStore })
  }
  if (file.size > 10 * 1024 * 1024) {
    return Response.json({ error: 'FILE_TOO_LARGE' }, { status: 413, headers: noStore })
  }
  const contentType = file.type.startsWith('image/') ? file.type : 'image/jpeg'
  const ext = EXT_BY_TYPE[contentType] ?? 'jpg'
  const key = `${userId}/${crypto.randomUUID()}.${ext}`

  await getFiles().upload(key, Buffer.from(await file.arrayBuffer()), {
    contentType,
  })

  return Response.json({ key, url: publicUrl(key) }, { headers: noStore })
}