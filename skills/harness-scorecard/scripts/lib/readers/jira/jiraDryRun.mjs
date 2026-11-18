// `node jiraDryRun.mjs [--cutoff YYYY-MM-DD] [--seen KEY,KEY…]` — one real read of Jira (GET only
// through jira-read.sh), printed as a count summary. Writes nothing; prints no field values
// beyond keys, labels and counts.
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { displayFieldCounts } from './features.mjs'
import { readJira } from './index.mjs'

const countBy = (items, keyOf) => items.reduce((acc, item) => ({ ...acc, [keyOf(item)]: (acc[keyOf(item)] ?? 0) + 1 }), {})
const lane = (rows, name) => rows.filter((r) => r.lane === name)

// Pure: readJira output → the dry-run report.
export const dryRunSummary = (out, { ms }) => {
  const defects = lane(out.rows, 'defect')
  const verify = lane(out.rows, 'verify')
  const onOwned = defects.filter((r) => r.facts.onOwnedFeature)
  const [receipt] = out.receipts
  return {
    receipt: { status: receipt.status, error: receipt.error, itemsRead: receipt.itemsRead, calls: receipt.calls, warnings: receipt.warnings },
    aiIssues: out.notes.aiIssues ?? null,
    aiByProject: out.notes.aiByProject ?? null,
    aiByLabel: out.notes.aiByLabel ?? null,
    searches: out.notes.searches ?? null,
    fieldNotes: out.notes.fields ?? null,
    defectRows: defects.length,
    verify: {
      rows: verify.length,
      byLabel: countBy(verify, (r) => r.facts.label ?? 'none'),
      reopened: countBy(verify.filter((r) => r.facts.label), (r) => String(r.facts.reopened)),
      labelDateBasis: countBy(verify.filter((r) => r.facts.label), (r) => r.facts.labelDateBasis ?? 'none'),
      eligible: verify.filter((r) => r.facts.eligible === true).length,
      eligibleWithLabel: verify.filter((r) => r.facts.eligible === true && r.facts.label).length,
    },
    ownedFeatures: out.notes.ownedFeatures ?? null,
    defectsOnOwnedFeatures: { total: onOwned.length, ai: onOwned.filter((r) => r.facts.aiClaimed).length, nonAi: onOwned.filter((r) => !r.facts.aiClaimed).length },
    reopenedDefects: defects.filter((r) => r.facts.reopenedAt).map((r) => r.id),
    archived: out.notes.archived ?? [],
    archiveFetches: out.notes.archiveFetches ?? [],
    escapes: lane(out.rows, 'escape').filter((r) => r.facts.escape).map((r) => r.id),
    escapeRows: lane(out.rows, 'escape').length,
    displayFields: displayFieldCounts(out.rows),
    quarantine: out.quarantine,
    seenObservations: countBy(out.seenKeys, (s) => s.observation.result ?? s.observation.kind),
    runtimeMs: ms,
  }
}

const main = async (args) => {
  const { values } = parseArgs({ args, options: { cutoff: { type: 'string', default: '2026-10-01' }, seen: { type: 'string', default: '' } } })
  const started = Date.now()
  const out = await readJira({ cutoff: values.cutoff, seenKeys: values.seen.split(',').map((k) => k.trim()).filter(Boolean) })
  process.stdout.write(`${JSON.stringify(dryRunSummary(out, { ms: Date.now() - started }), null, 2)}\n`)
  return out.receipts[0].status === 'error' ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code })
}
