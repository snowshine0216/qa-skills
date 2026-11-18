// Evidence for one authored PR (SPEC-unit-details §2.7). `listAuthorRun` is the I/O boundary: one run
// folder under output/qa-wdio-author/<KEY>/runs/<run>/, read with the same bounded, symlink-safe
// folder reader as the other evidence (evidenceListing.mjs). It lists only markdown (HANDOFF.md,
// reports/*.md, halt_*.md) and the stage statuses from task.json; no JSON or log file is listed or
// served. `authorBundle` is pure: PR link, merge and first-CI state, how the PR joined its feature
// and why it counts, the run and its sessions, and the contract TCs with their spec files.
import { join } from 'node:path'
import { mergedReason, prLabel } from '../metrics/author.mjs'
import { KEY, folderReader, readCapped } from './evidenceListing.mjs'
import { list, receiptView } from './evidenceParts.mjs'

const ROOT = 'qa-wdio-author'
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const STAGE = /^[a-z_]{1,32}$/
const STATUS = /^[a-z_-]{1,32}$/
const TASK_BYTES = 64 * 1024
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

const stagesOf = (abs) => {
  try {
    const stages = JSON.parse(readCapped(join(abs, 'task.json'), TASK_BYTES))?.stages ?? {}
    return Object.entries(stages).filter(([name, s]) => STAGE.test(name) && STATUS.test(s?.status ?? '')).map(([name, s]) => [name, s.status])
  } catch { return [] }
}

// → { ref, handoff, reports, halts, stages } | null (bad key or run id, missing or symlinked folder).
export const listAuthorRun = ({ outputDir, key, runId }) => {
  if (typeof key !== 'string' || !KEY.test(key) || typeof runId !== 'string' || !RUN_ID.test(runId)) return null
  const root = join(outputDir, ROOT)
  const r = folderReader(root)
  const runs = join(root, key, 'runs')
  if (!r.dirsIn(root).includes(key) || !r.dirsIn(runs).includes(runId)) return null
  const ref = `${ROOT}/${key}/runs/${runId}`
  const abs = join(outputDir, ref)
  return {
    ref, handoff: r.hasFile(abs, 'HANDOFF.md') ? `${ref}/HANDOFF.md` : null,
    reports: r.filesIn(join(abs, 'reports'), /\.md$/).map((n) => `${ref}/reports/${n}`),
    halts: r.filesIn(abs, /^halt_[A-Za-z0-9_-]+\.md$/).map((n) => `${ref}/${n}`),
    stages: stagesOf(abs),
  }
}

const urlOf = (f) => (typeof f.pr === 'number' && REPO.test(f.repo ?? '') ? `https://github.com/${f.repo}/pull/${f.pr}` : null)
const featureTitle = (rows, key) => rows.find((r) => r.id === `feature:${key}`)?.facts?.summary ?? null

const header = (target, rows) => {
  const f = target.facts
  return {
    pr: prLabel(f), url: urlOf(f), key: f.key ?? null, title: featureTitle(rows, f.key), merged: f.merged ?? null, mergedAt: f.mergedAt ?? null,
    firstCiGreen: f.firstCiGreen ?? null, prJoinedBy: f.prJoinedBy ?? null, noRun: f.noRun === true, why: mergedReason(target)?.text ?? null,
  }
}

// Sessions the ledger says paid for this row (author runs keep no receipt files).
const sessionsOf = (rows, id) => rows.filter((r) => r.lane === 'session-usage' && list(r.facts?.attribution?.rowIds).includes(id))
  .map((r) => receiptView(rows, null)({ file: null, runtime: r.facts.runtime ?? null, sessionId: r.facts.sessionId ?? null }))

const runSection = (target, rows, listing) => {
  const f = target.facts
  if (!f.runId) return null
  return {
    runId: f.runId, status: f.runStatus ?? null, prStage: f.prStatus ?? null, authorStage: f.authorStage ?? null,
    ref: listing?.ref ?? null, handoff: listing?.handoff ?? null, reports: list(listing?.reports), halts: list(listing?.halts),
    stages: list(listing?.stages), sessions: sessionsOf(rows, target.id),
  }
}

// target: an author-pr row; listing: listAuthorRun(...) or null.
export const authorBundle = (target, rows, listing) => ({
  id: target.id, kind: 'author', header: header(target, rows), run: runSection(target, rows, listing), contract: list(target.facts.contract),
})
