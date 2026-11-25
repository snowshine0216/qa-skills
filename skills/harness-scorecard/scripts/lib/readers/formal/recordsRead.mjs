// I/O: the TLC run records (output/qa-test-plan/models/**/run.json) and the PBT summaries
// (output/qa-formal/pbt/**/summary.json). Summaries only: raw Bombadil traces are never opened.
import { basename, dirname, join } from 'node:path'
import { walkFiles } from '../shared/files.mjs'
import { pbtFacts, tlcRunFacts } from './records.mjs'
import { dayOf, formalRow, projectOf } from './rows.mjs'
import { isDir, readJson, readText } from './files.mjs'
import { parseBreakPaths } from './breakPaths.mjs'

const filesNamed = (root, name) => (isDir(root) ? walkFiles(root).filter((rel) => basename(rel) === name).sort() : [])

const invalid = (ref, problems) => ({ ref, reason: 'FORMAL_RECORD_INVALID', detail: problems.join('; ') })

// One record file → { row } | { quarantine }. toFacts(json, key) → { facts } | { problems }.
const readRecord = (abs, ref, key, toFacts) => {
  const json = readJson(abs, ref)
  if (json.quarantine) return { quarantine: json.quarantine }
  const built = toFacts(json.value, key)
  return built.problems ? { quarantine: invalid(ref, built.problems) } : { facts: built.facts, hash: json.hash }
}

const collect = (reads, toRow) => ({
  rows: reads.filter((r) => r.facts).map(toRow),
  quarantine: reads.flatMap((r) => [r.quarantine, r.extra]).filter(Boolean),
  itemsRead: reads.filter((r) => r.facts).length,
})

// <Module>/<stamp>[/out]/run.json → key <Module>/<stamp>.
const runKey = (rel) => dirname(rel).replace(/\/out$/, '')

// The run's break paths from <Module>/<stamp>/out/report.md: null when there is no report (a run that stopped
// before the statechart); an unreadable one is quarantined and the run still counts.
const withPaths = (modelsRoot, rel, read) => {
  if (!read.facts) return read
  const ref = `qa-test-plan/models/${runKey(rel)}/out/report.md`
  const report = readText(join(modelsRoot, runKey(rel), 'out', 'report.md'), ref)
  return { ...read, facts: { ...read.facts, paths: parseBreakPaths(report.text ?? null) }, extra: report.quarantine ?? null }
}

export const readTlcRuns = (modelsRoot, readAt) => {
  const reads = filesNamed(modelsRoot, 'run.json').map((rel) => {
    const ref = `qa-test-plan/models/${rel}`
    return { ref, key: runKey(rel), ...withPaths(modelsRoot, rel, readRecord(join(modelsRoot, rel), ref, null, tlcRunFacts)) }
  })
  // run: the record's path relative to the main checkout, as a runs.jsonl pointer names it (the merge key).
  return collect(reads, (r) => formalRow({
    kind: 'tlc-run', key: r.key, date: dayOf([r.facts.startedAt, r.facts.endedAt], readAt), project: projectOf(r.facts.folder),
    facts: { ...r.facts, run: `output/${r.ref}` }, ref: r.ref, hash: r.hash, readAt,
  }))
}

export const readPbtRuns = (pbtRoot, readAt) => {
  const reads = filesNamed(pbtRoot, 'summary.json').map((rel) => {
    const ref = `qa-formal/pbt/${rel}`
    return { ref, key: dirname(rel), ...readRecord(join(pbtRoot, rel), ref, dirname(rel), pbtFacts) }
  })
  return collect(reads, (r) => formalRow({
    kind: 'pbt-run', key: r.key, date: dayOf([r.facts.startedAt, r.facts.endedAt], readAt), project: projectOf(r.facts.featureKey),
    facts: r.facts, ref: r.ref, hash: r.hash, readAt,
  }))
}
