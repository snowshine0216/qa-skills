import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { extractSpectreTestUid } from './fetch-spectre.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

// Pure: build the POST URL from a spectreUrl.
// Returns null if uid cannot be extracted.
// Throws if SPECTRE_BASE_URL is configured and spectreUrl origin doesn't match (SSRF guard).
export function buildUpdateBaselineUrl(spectreUrl, config = {}) {
  const uid = extractSpectreTestUid(spectreUrl)
  if (!uid) return null
  const origin = new URL(spectreUrl).origin
  if (config.SPECTRE_BASE_URL) {
    const allowedOrigin = new URL(config.SPECTRE_BASE_URL).origin
    if (origin !== allowedOrigin) {
      throw new Error(`SSRF guard: spectreUrl origin "${origin}" is not the configured SPECTRE_BASE_URL "${allowedOrigin}"`)
    }
  }
  return `${origin}/tests/${uid}`
}

// I/O: POST to Spectre to update the baseline image.
// Retries once on 5xx. Returns { uid, url, status }.
export async function updateSpectreBaseline(spectreUrl, config = {}) {
  const uid = extractSpectreTestUid(spectreUrl)
  if (!uid) throw new Error(`Cannot extract test UID from spectreUrl: ${spectreUrl}`)
  const origin = new URL(spectreUrl).origin
  if (config.SPECTRE_BASE_URL) {
    const allowedOrigin = new URL(config.SPECTRE_BASE_URL).origin
    if (origin !== allowedOrigin) {
      throw new Error(`SSRF guard: spectreUrl origin "${origin}" is not the configured SPECTRE_BASE_URL "${allowedOrigin}"`)
    }
  }
  const url = `${origin}/tests/${uid}`
  const headers = {}
  if (config.SPECTRE_API_TOKEN) headers['Authorization'] = `Bearer ${config.SPECTRE_API_TOKEN}`
  const doPost = () => fetch(url, { method: 'POST', headers, signal: AbortSignal.timeout(15_000) })
  let res = await doPost()
  if (res.status >= 500) {
    await new Promise(r => setTimeout(r, 2000))
    res = await doPost()
  }
  if (!res.ok) throw new Error(`Spectre update baseline failed: ${res.status} ${res.statusText}`)
  return { uid, url, status: res.status }
}

// Pure: run async fn over items with at most `limit` concurrent executions.
function withConcurrencyLimit(items, limit, fn) {
  const results = []
  const run = async () => {
    for (let i = 0; i < items.length; i += limit) {
      const batch = items.slice(i, i + limit)
      results.push(...await Promise.all(batch.map(fn)))
    }
  }
  return run().then(() => results)
}

// I/O: iterate failures, POST to Spectre for each update_baseline verdict with a spectreUrl.
// Returns array of { tcId, uid, url, status, error? }. Never throws — errors are captured per entry.
export async function updateBaselineForFailures(failures, config = {}) {
  const candidates = failures.filter(f => f.verdict?.verdict === 'update_baseline' && f.spectreUrl)
  return withConcurrencyLimit(candidates, 5, async f => {
    let uid
    try { uid = extractSpectreTestUid(f.spectreUrl) } catch { uid = null }
    try {
      const result = await updateSpectreBaseline(f.spectreUrl, config)
      return { tcId: f.tcId, uid: result.uid, url: result.url, status: result.status }
    } catch (err) {
      // uid available (extracted before try); url not available if error thrown inside try
      return { tcId: f.tcId, uid, url: null, status: null, error: err.message }
    }
  })
}

// CLI entry point: node update-spectre-baselines.mjs <run-dir>
// Reads final-failures.json from run-dir, POSTs to Spectre for update_baseline verdicts.
// Writes baselines-updated.json to run-dir.
if (isMainModule(import.meta.url)) {
  const { mergeConfig, loadDotenv } = await import('../../../lib/env.mjs')
  const runDir = process.argv[2]
  if (!runDir) {
    console.error('Usage: update-spectre-baselines.mjs <run-dir>')
    process.exit(1)
  }
  const config = mergeConfig(process.env, loadDotenv())
  const failures = JSON.parse(readFileSync(join(runDir, 'final-failures.json'), 'utf8'))
  const results = await updateBaselineForFailures(failures, config)
  writeFileSync(join(runDir, 'baselines-updated.json'), JSON.stringify(results, null, 2))
  const succeeded = results.filter(r => !r.error).length
  const failed = results.filter(r => r.error).length
  console.log(`[update-spectre-baselines] done: ${succeeded} updated, ${failed} failed`)
  for (const r of results.filter(r => r.error)) {
    console.error(`  ${r.tcId}: ${r.error}`)
  }
  if (failed > 0) process.exit(1)
}
