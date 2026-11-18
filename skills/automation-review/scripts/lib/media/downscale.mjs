// Converter I/O edge (T10a): a small thumbnail JPEG and a medium lightbox JPEG next to each
// downloaded Spectre image, with macOS's built-in /usr/bin/sips (no new dependency).
// execFile with an argument array (no shell), absolute binary path (no PATH lookup), bounded
// timeout. sips exits 0 even when it skips an unreadable input, so every output is accepted
// only when it carries a JPEG signature. Each copy goes to a temp file in the same folder and
// is renamed into place. Any failure (sips missing, error, timeout, bad output) → null for that
// copy; the caller warns and the render falls back to the original.
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { DERIVATIVES, derivativePath } from './derivatives.mjs'
import { imageType } from './imageType.mjs'

export const SIPS = '/usr/bin/sips'
export const SIPS_TIMEOUT_MS = 30_000
const OPTIONS = Object.freeze({ encoding: 'utf8', timeout: SIPS_TIMEOUT_MS, maxBuffer: 1024 * 1024 })

const defaultRun = (file, args, options) => promisify(execFile)(file, args, options)

/** `-g` reads a property; only the pixel size is asked for. */
export const probeArgs = (src) => ['-g', 'pixelWidth', '-g', 'pixelHeight', src]

/** The longer side from `sips -g` output, or null when sips printed no size. */
export const parseMaxSide = (stdout) => {
  const w = /pixelWidth:\s*(\d+)/.exec(String(stdout))
  const h = /pixelHeight:\s*(\d+)/.exec(String(stdout))
  return w && h ? Math.max(Number(w[1]), Number(h[1])) : null
}

/**
 * `-s format jpeg` writes JPEG; `-s formatOptions <n>` is the JPEG quality in percent;
 * `-Z <px>` (--resampleHeightWidthMax) scales so the longer side is <px>, keeping the aspect
 * ratio. sips -Z also enlarges, so it is passed only when the image is larger. `--out` keeps
 * the original untouched.
 */
export const convertArgs = (src, out, { maxPx, quality }, maxSide) => [
  '-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality),
  ...(maxSide > maxPx ? ['-Z', String(maxPx)] : []),
  src, '--out', out,
]

const convertOne = async (run, src, kind, maxSide) => {
  const dest = derivativePath(src, kind)
  const tmp = join(dirname(dest), `.${randomUUID()}.tmp.jpg`)
  try {
    await run(SIPS, convertArgs(src, tmp, DERIVATIVES[kind], maxSide), OPTIONS)
    const buf = await readFile(tmp)
    if (imageType(buf) !== 'jpg') throw new Error('sips output is not a JPEG')
    await rename(tmp, dest)
    return { path: dest, bytes: buf.length }
  } catch {
    await rm(tmp, { force: true })
    return null
  }
}

const probe = async (run, src) => {
  try {
    return parseMaxSide((await run(SIPS, probeArgs(src), OPTIONS)).stdout)
  } catch {
    return null
  }
}

/**
 * @param {string} src absolute path of a signature-checked PNG/JPEG
 * @param {{ run?: Function }} deps run = execFile boundary (file, args, options) → { stdout }
 * @returns {Promise<{ thumb: { path, bytes } | null, view: { path, bytes } | null }>}
 */
export const makeDerivatives = async (src, { run = defaultRun } = {}) => {
  const maxSide = await probe(run, src)
  if (maxSide === null) return { thumb: null, view: null }
  const thumb = await convertOne(run, src, 'thumb', maxSide)
  const view = await convertOne(run, src, 'view', maxSide)
  return { thumb, view }
}
