import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

export function toSpectreJsonUrl(spectreUrl) {
  const url = new URL(spectreUrl)
  url.hash = ''
  return url.href + '.json'
}

/**
 * Pure: extract the numeric test UID from a Spectre URL fragment.
 * e.g. "http://10.23.33.4:3000/.../runs/887#test_6382336" → "6382336"
 * Returns null if no fragment or empty uid.
 */
export function extractSpectreTestUid(spectreUrl) {
  const { hash } = new URL(spectreUrl)
  if (!hash) return null
  const uid = hash.replace('#', '').replace(/^test_/, '')
  if (!uid || !/^\d+$/.test(uid)) return null
  return uid
}

async function downloadImage(imageUrl, destPath) {
  const res = await fetch(imageUrl, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`Failed to download image ${imageUrl}: ${res.status}`)
  const buf = await res.arrayBuffer()
  writeFileSync(destPath, Buffer.from(buf))
  return destPath
}

export async function fetchSpectreImages(spectreUrl, screenshotDir) {
  const unavailable = { spectreStatus: 'unavailable', baselineImg: null, actualImg: null, diffImg: null }

  try {
    const { origin } = new URL(spectreUrl)
    const uid = extractSpectreTestUid(spectreUrl)

    // Spectre uses Dragonfly-signed /media/<base64>?sha=<hmac> URLs that cannot be
    // reconstructed from UIDs alone. Fetch the HTML run page which contains the
    // pre-signed hrefs, then extract them from the matching test row.
    const runUrl = new URL(spectreUrl)
    runUrl.hash = ''
    const res = await fetch(runUrl.href, { signal: AbortSignal.timeout(30_000) })

    if (!res.ok) return unavailable

    const html = await res.text()

    // Find the correct test row by id="test_<uid>"; fall back to first row.
    const rowPattern = uid
      ? new RegExp(`<tr[^>]*id="test_${uid}"[^>]*>([\\s\\S]*?)</tr>`)
      : /<tr[^>]*id="test_\d+"[^>]*>([\s\S]*?)<\/tr>/
    const rowMatch = html.match(rowPattern)
    if (!rowMatch) return unavailable

    // Column order in Spectre: baseline (col 2), actual/candidate (col 3), diff (col 4)
    const mediaLinks = [...rowMatch[1].matchAll(/href="(\/media\/[^"]+)"/g)].map(m => m[1])
    if (mediaLinks.length < 3) return unavailable

    const [baselineUrl, actualUrl, diffUrl] = mediaLinks.map(path => `${origin}${path}`)

    mkdirSync(screenshotDir, { recursive: true })

    const baselinePath = join(screenshotDir, 'baseline.png')
    const actualPath = join(screenshotDir, 'actual.png')
    const diffPath = join(screenshotDir, 'diff.png')

    const baselineImg = await downloadImage(baselineUrl, baselinePath).catch(e => {
      console.error('fetch-spectre: baseline download failed', e)
      return null
    })

    const actualImg = await downloadImage(actualUrl, actualPath).catch(e => {
      console.error('fetch-spectre: actual download failed', e)
      return null
    })

    const diffImg = await downloadImage(diffUrl, diffPath).catch(e => {
      console.error('fetch-spectre: diff download failed', e)
      return null
    })

    const allImagesAvailable = Boolean(baselineImg && actualImg && diffImg)
    return { baselineImg, actualImg, diffImg, spectreStatus: allImagesAvailable ? 'ok' : 'partial' }
  } catch (err) {
    // TypeError (fetch network failure), TimeoutError, AbortError are transient — return unavailable
    // so the report can still be generated. Any other error is unexpected and re-thrown so it surfaces.
    if (err instanceof TypeError || err.name === 'TimeoutError' || err.name === 'AbortError') {
      console.error('fetch-spectre: network error fetching spectre images', err)
      return unavailable
    }
    throw err
  }
}
