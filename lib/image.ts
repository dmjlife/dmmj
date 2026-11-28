function readAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

/**
 * Decode + downscale an image onto a white-flattened canvas, so it fits both
 * localStorage (data URL) and the Neon `uploads` bucket (Blob).
 */
async function scaledCanvas(file: File, maxDim: number): Promise<HTMLCanvasElement | null> {
  const dataURL = await readAsDataURL(file)
  const img = new Image()
  img.src = dataURL
  try {
    await img.decode()
  } catch {
    return null // not decodable (e.g. exotic format)
  }
  const w = img.naturalWidth || 1
  const h = img.naturalHeight || 1
  const scale = Math.min(1, maxDim / Math.max(w, h))
  const cw = Math.max(1, Math.round(w * scale))
  const ch = Math.max(1, Math.round(h * scale))
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#ffffff' // flatten transparency for JPEG
  ctx.fillRect(0, 0, cw, ch)
  ctx.drawImage(img, 0, 0, cw, ch)
  return canvas
}

/** Downscale + re-encode as a JPEG data URL (localStorage path). */
export async function compressImage(file: File, maxDim = 1280, quality = 0.82): Promise<string> {
  const dataURL = await readAsDataURL(file)
  const canvas = await scaledCanvas(file, maxDim)
  if (!canvas) return dataURL
  try {
    return canvas.toDataURL('image/jpeg', quality)
  } catch {
    return dataURL
  }
}

/** Downscale + re-encode as a JPEG Blob (Neon Object Storage path). */
export async function compressImageBlob(file: File, maxDim = 1280, quality = 0.82): Promise<Blob> {
  const canvas = await scaledCanvas(file, maxDim)
  if (canvas) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob) return blob
  }
  return file // not decodable — upload as-is
}