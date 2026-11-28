import 'server-only'
import { Files } from 'files-sdk'
import { neon } from 'files-sdk/neon'
import { getEnv } from './env'

/**
 * The `uploads` bucket declared in `neon.ts` (public_read — its URLs are
 * rendered straight into `<img>` tags from other devices). The neon adapter
 * resolves credentials/endpoint/region from the `AWS_*` env vars that
 * `neon env pull` writes.
 */
let files: Files | undefined

export function getFiles(): Files {
  if (files) return files
  const env = getEnv()
  return (files ??= new Files({
    adapter: neon({
      bucket: 'uploads',
      endpoint: env.storage.endpoint,
      region: env.storage.region,
      accessKeyId: env.storage.accessKeyId,
      secretAccessKey: env.storage.secretAccessKey,
    }),
  }))
}

/** Public URL for an object in the uploads bucket (public_read access). */
export function publicUrl(key: string): string {
  return `${getEnv().storage.endpoint.replace(/\/$/, '')}/uploads/${key}`
}