// Evidence for one Defect verify (SPEC-unit-details §2.7). `listVerifyRuns` is the I/O boundary: the
// strategy-test run folders under output/defect-verify/<KEY>/, read with the same bounded, symlink-safe
// folder reader as the other evidence (evidenceListing.mjs). `verifyBundle` is pure: the verify row,
// its defect's Jira state, why it counts, and each run with its files and its sessions (the model of the run's
// task-metric record; a session's cost is not recorded, T41). Network logs (*-network.txt) are never listed or served.
import { join } from 'node:path'
import { decisionReason } from '../metrics/verify.mjs'
import { HEAD_BYTES, IMAGE, KEY, folderReader, headingTitle, readCapped, receiptsIn } from './evidenceListing.mjs'
import { list, receiptView, recordsUnder } from './evidenceParts.mjs'

const ROOT = 'defect-verify'
const RESULTS = 'results.md'
const day = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null)
const firstHeading = (text) => headingTitle(text, '\u0000')

const runEntry = (r, outputDir, key, run) => {
  const rel = `${ROOT}/${key}/${run}`
  const abs = join(outputDir, rel)
  const hasResults = r.hasFile(abs, RESULTS)
  return {
    run, ref: rel, results: hasResults ? `${rel}/${RESULTS}` : null,
    headline: hasResults ? firstHeading(readCapped(join(abs, RESULTS), HEAD_BYTES)) : null,
    shots: r.filesIn(join(abs, 'screenshots'), IMAGE).map((name) => `${rel}/screenshots/${name}`),
    receipts: receiptsIn(r, abs, rel),
  }
}

// → [{ run, ref, results, headline, shots, receipts }], oldest run first; [] for a bad key or no folder.
export const listVerifyRuns = ({ outputDir, key }) => {
  if (typeof key !== 'string' || !KEY.test(key)) return []
  const root = join(outputDir, ROOT)
  const r = folderReader(root)
  if (!r.dirsIn(root).includes(key)) return []
  return r.dirsIn(join(root, key)).map((run) => runEntry(r, outputDir, key, run))
}

const header = (target, defect) => {
  const f = target.facts ?? {}
  const d = defect?.facts ?? {}
  return {
    key: target.id.slice('verify:'.length), title: d.summary ?? null, status: d.status ?? null, resolution: d.resolution ?? null,
    resolved: day(d.resolutiondate), label: f.label ?? null, labelName: f.labelName ?? null, labelDay: day(f.labelAt),
    labelDateBasis: f.labelDateBasis ?? null, reopened: f.reopened ?? null, eligible: f.eligible ?? null,
    features: list(f.featureKeys), why: decisionReason(target)?.text ?? null,
  }
}

// The model of the run folder's first record (by path), or null.
const recordModel = (rows, ref) => recordsUnder(rows, ref)[0]?.model ?? null

// target: the verify row; rows: the ledger; runs: listVerifyRuns(...).
export const verifyBundle = (target, rows, runs) => {
  const defect = rows.find((r) => r.id === `defect:${target.id.slice('verify:'.length)}`)
  return {
    id: target.id, kind: 'verify', header: header(target, defect),
    runs: list(runs).map(({ receipts, ...run }) => ({ ...run, sessions: list(receipts).map(receiptView(recordModel(rows, run.ref))) })),
  }
}
