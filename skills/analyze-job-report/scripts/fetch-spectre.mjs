import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

export function toSpectreJsonUrl(spectreUrl) {
  const url = new URL(spectreUrl)
  url.hash = ''
  return url.href + '.json'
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
    const jsonUrl = toSpectreJsonUrl(spectreUrl)
    const res = await fetch(jsonUrl, { signal: AbortSignal.timeout(30_000) })

    if (!res.ok) return unavailable

    const data = await res.json()
    const { origin } = new URL(spectreUrl)

    const fragment = new URL(spectreUrl).hash.replace('#', '')
    const uid = fragment.replace(/^test_/, '')

    const test = uid
      ? (data.tests ?? []).find(t => String(t.id) === uid) ?? data.tests?.[0]
      : data.tests?.[0]

    if (!test) return unavailable

    mkdirSync(screenshotDir, { recursive: true })

    const resolve = (path) => {
      if (!path) return null
      return path.startsWith('http') ? path : `${origin}${path}`
    }

    const baselineUrl = resolve(test.baseline?.screenshot?.image_url)
    const actualUrl = resolve(test.candidate?.screenshot?.image_url)
    const diffUrl = resolve(test.diff?.image_url)

    if (!baselineUrl || !actualUrl || !diffUrl) return unavailable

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
