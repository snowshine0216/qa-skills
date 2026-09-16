import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'

export function formatInvalidationBanner(classification) {
  if (!classification || classification.state === 'active') return null
  const kind = classification.state === 'invalidated_legacy' ? 'legacy' : 'yes'
  const detail = classification.detail ?? ''
  return `Invalidated: ${kind} — ${classification.source}: ${detail}`
}

export function formatInvalidatedRuns(rows) {
  if (rows == null) return null
  if (rows.length === 0) return 'Invalidated runs:\n  (none)'
  const lines = rows.map((row) => {
    const label = row.state === 'invalidated_legacy' ? 'invalidated (legacy)' : 'invalidated'
    return `  ✗ ${row.dir_name}  ${label}  ${row.source}  ${row.detail ?? ''}`
  })
  return ['Invalidated runs:', ...lines].join('\n')
}

export async function reconcileUnlessInvalidated({ runDir, classification }) {
  if (classification?.state !== 'active') return
  try {
    const { reconcileFromDisk } = await import('../unit-commit/reconciler.mjs')
    await reconcileFromDisk(runDir)
  } catch (err) {
    if (/^LEGACY_LAYOUT/.test(err.message)) {
      console.error(err.message)
      process.exit(2)
    }
    if (err.code === 'V2_MANIFEST_REQUIRED') {
      console.error(`⚠ reconcile skipped: V2_MANIFEST_REQUIRED — ${err.message}`)
    }
  }
}

export async function rewriteUsageUnlessInvalidated({ runDir, classification }) {
  if (classification?.state !== 'active') return
  try {
    const { aggregateRunUsage } = await import('../run-reporting/runUsageAggregator.mjs')
    const fresh = await aggregateRunUsage({ runDir })
    if (fresh.canonical.coverage_status !== 'not_reported') {
      await writeJsonAtomic(join(runDir, 'run_usage.json'), fresh.canonical)
    }
  } catch (_) {}
}
