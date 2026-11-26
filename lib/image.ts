function readAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

/**
 * Downscale + re-encode an image file as JPEG so it fits in localStorage
 * (the ~5MB quota is the constraint until cloud sync lands).
 */
export async function compressImage(file: File, maxDim = 1280, quality = 0.82): Promise<string> {
  const dataURL = await readAsDataURL(file)
  const img = new Image()
  img.src = dataURL
  try {
    await img.decode()
  } catch {
    return dataURL // not decodable (e.g. exotic format) — store as-is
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
  if (!ctx) return dataURL
  ctx.fillStyle = '#ffffff' // flatten transparency for JPEG
  ctx.fillRect(0, 0, cw, ch)
  ctx.drawImage(img, 0, 0, cw, ch)
  try {
    return canvas.toDataURL('image/jpeg', quality)
  } catch {
    return dataURL
  }
}