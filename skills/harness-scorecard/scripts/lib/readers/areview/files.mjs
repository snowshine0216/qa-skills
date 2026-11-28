// I/O for the areview reader: list profiles and run folders under <dataRoot>/output/automation-review,
// read each run's files through the size-capped, no-symlink candidate reader, and run the pure
// contract checks at once, so a raw case (with its secrets) never leaves this module. Read-only.
// A problem is { reason, detail }: NOT_JSON / CANDIDATE_* / UNREADABLE for the file itself, else
// the check's reason with the validator's first error as detail.
import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { parseRunId, slug } from '../../../../../../lib/qa-review/index.mjs'
import { AREVIEW_OUTPUT_DIR, REGISTRY_DIR_NAME } from '../../../../../../lib/qa-review/dataRoot.mjs'
import { readCandidate } from '../shared/files.mjs'
import { checkHand, checkLine, checkStamp, checkSummary, publicCase } from './validate.mjs'
import { runFacts } from './runRows.mjs'
import { requireReviewPath } from './scope.mjs'

export const AREVIEW_DIR = AREVIEW_OUTPUT_DIR
const REGISTRY = REGISTRY_DIR_NAME
// The hand-check spawn manifests, not results: batch 1 and its retry, batch n and its retry (automation-review hand batches).
const HAND_MANIFEST = /^manifest(-batch-\d+)?(-retry)?\.json$/
const STAMP = /^session-.+\.json$/

const entries = (dataRoot, dir) => {
  try {
    requireReviewPath(dataRoot, dir)
    return readdirSync(dir, { withFileTypes: true })
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code) || error.message === 'CANDIDATE_OUTSIDE_REVIEW_ROOT') return []
    throw error
  }
}

// Dirent types come from lstat: a symlink is neither a directory nor a file here.
export const listDirs = (dataRoot, dir) => entries(dataRoot, dir).filter((e) => e.isDirectory()).map((e) => e.name).sort()
export const listFiles = (dataRoot, dir) => entries(dataRoot, dir).filter((e) => e.isFile()).map((e) => e.name).sort()

const readText = (dataRoot, abs) => {
  try {
    requireReviewPath(dataRoot, abs)
    return readCandidate(abs)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    return { problem: { reason: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE', detail: null } }
  }
}

const parseJson = (text) => {
  try {
    return { value: JSON.parse(text) }
  } catch {
    return { problem: { reason: 'NOT_JSON', detail: null } }
  }
}

// null when the file is missing; else the check's result plus the file hash, or { problem }.
export const readChecked = (dataRoot, abs, check, reason) => {
  const file = readText(dataRoot, abs)
  if (file === null || file.problem) return file
  const parsed = parseJson(file.text)
  if (parsed.problem) return parsed
  const checked = check(parsed.value)
  return checked.error ? { problem: { reason, detail: checked.error } } : { ...checked, hash: file.hash }
}

const readCase = (dataRoot, dir, ref, entry) => {
  const name = `${slug(entry.caseId)}.json`
  const read = readChecked(dataRoot, join(dir, 'cases', name), (raw) => publicCase(raw, entry.caseId), 'INVALID_CASE')
  return { caseId: entry.caseId, ref: `${ref}/cases/${name}`, ...(read ?? { problem: { reason: 'CASE_FILE_MISSING', detail: null } }) }
}

const readHands = (dataRoot, dir, ref, runId) => listFiles(dataRoot, join(dir, 'hand')).filter((n) => n.endsWith('.json') && !HAND_MANIFEST.test(n))
  .map((name) => ({ ref: `${ref}/hand/${name}`, ...readChecked(dataRoot, join(dir, 'hand', name), (v) => checkHand(v, runId), 'INVALID_HAND_RESULT') }))

const readStamps = (dataRoot, dir, ref) => listFiles(dataRoot, join(dir, 'receipts')).filter((n) => STAMP.test(n))
  .map((name) => ({ ref: `${ref}/receipts/${name}`, ...readChecked(dataRoot, join(dir, 'receipts', name), checkStamp, 'STAMP_INVALID') }))

// run.json → { ref, hash, facts } with plain values only (runFacts), or null when missing / unreadable.
const readRunFile = (dataRoot, dir, ref) => {
  const run = readChecked(dataRoot, join(dir, 'run.json'), (value) => ({ facts: runFacts(value) }), 'INVALID_RUN')
  return run?.facts ? { ref: `${ref}/run.json`, hash: run.hash, facts: run.facts } : null
}

// hands: null while the run awaits the hand check (hand/ then holds agent outputs, not results).
const readRun = (dataRoot, profile, folder) => {
  const dir = join(dataRoot, AREVIEW_DIR, profile, folder)
  const ref = relative(dataRoot, dir)
  const runId = `${profile}:${folder}`
  const summary = readChecked(dataRoot, join(dir, 'review-summary.json'), (v) => checkSummary(v, runId), 'INVALID_SUMMARY')
  const runFile = readRunFile(dataRoot, dir, ref)
  const state = runFile?.facts.state ?? null
  return {
    runId, profile, run: parseRunId(runId), ref, state, runFile, summary: summary ? { ref: `${ref}/review-summary.json`, ...summary } : null,
    cases: summary?.summary ? summary.summary.cases.map((entry) => readCase(dataRoot, dir, ref, entry)) : [],
    hands: state === 'awaiting-hand' ? null : readHands(dataRoot, dir, ref, runId),
    stamps: readStamps(dataRoot, dir, ref),
  }
}

/** Every run folder of every profile (folders that are not run ids are not runs). */
export const readRuns = (dataRoot) => {
  const base = join(dataRoot, AREVIEW_DIR)
  return listDirs(dataRoot, base).filter((p) => p !== REGISTRY && !p.startsWith('.')).flatMap((profile) =>
    listDirs(dataRoot, join(base, profile)).filter((folder) => parseRunId(`${profile}:${folder}`) !== null).map((folder) => readRun(dataRoot, profile, folder)))
}

/** A registry .jsonl → null when missing, else { ref, lines: [{ n, value } | { n, problem }] }. */
export const readLines = (dataRoot, abs, kind, reason) => {
  const ref = relative(dataRoot, abs)
  const file = readText(dataRoot, abs)
  if (file === null) return null
  if (file.problem) return { ref, lines: [{ n: null, problem: file.problem }] }
  const lines = file.text.split('\n').map((line, i) => ({ line, n: i + 1 })).filter((l) => l.line.trim() !== '').map(({ line, n }) => {
    const parsed = parseJson(line)
    if (parsed.problem) return { n, problem: parsed.problem }
    const checked = checkLine(kind, parsed.value)
    return checked.error ? { n, problem: { reason, detail: checked.error } } : { n, value: checked.value }
  })
  return { ref, lines }
}
