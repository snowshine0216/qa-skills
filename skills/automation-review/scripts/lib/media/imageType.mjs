// Image signature check shared by the Spectre download edge and the renderer. Pure.
// Only PNG and JPEG are accepted; anything else is never written or embedded.

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const JPEG = Buffer.from([0xff, 0xd8, 0xff])

const startsWith = (buf, sig) => buf.length >= sig.length && buf.subarray(0, sig.length).equals(sig)

/** 'png' | 'jpg' | null */
export const imageType = (buf) => {
  if (!Buffer.isBuffer(buf)) return null
  if (startsWith(buf, PNG)) return 'png'
  return startsWith(buf, JPEG) ? 'jpg' : null
}

export const MIME = Object.freeze({ png: 'image/png', jpg: 'image/jpeg' })
