// readSkillRuns: primary-checkout output/ → plan-scenario, run-finding, author-pr and explore-run rows with one
// receipt per source. I/O edge; read-only; size-capped. Folders are walked without following
// symlinks; a run's issue files may be symlinks whose real path stays inside the run folder
// (runIssueFiles.mjs).
import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { readRunsInWindow } from '../../../../../../lib/qa-plans/run-reader/readRuns.mjs'
import { readCandidate } from '../shared/files.mjs'
import { linkedCaseFiles, parseCaseHeadings } from './planMatch.mjs'
import { buildPlanRows } from './testPlan.mjs'
import { buildRunRows } from './testRun.mjs'
import { readRunIssueFiles } from './runIssueFiles.mjs'
import { buildAuthorRow, dedupeAuthorRows } from './author.mjs'
import { readExploreRuns } from './exploreRunIndex.mjs'

const JIRA_FOLDER = /^[A-Z][A-Z0-9_]*-\d+$/

const subdirs = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name).sort()
  } catch {
    return []
  }
}

// → { text, hash } | { missing: true } | { quarantine }. A missing file is not an error.
const tryRead = (abs, ref) => {
  try {
    return readCandidate(abs)
  } catch (error) {
    if (error.code === 'ENOENT') return { missing: true }
    return { quarantine: { ref, reason: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE', detail: null } }
  }
}

const tryJson = (abs, ref) => {
  const read = tryRead(abs, ref)
  if (!read.text) return read
  try {
    return { value: JSON.parse(read.text), hash: read.hash }
  } catch (error) {
    return { quarantine: { ref, reason: 'JSON_UNPARSEABLE', detail: error.message.split('\n')[0] } }
  }
}

const quarantined = (...reads) => reads.map((r) => r.quarantine).filter(Boolean)
const dayOf = (abs) => lstatSync(abs).birthtime.toISOString().slice(0, 10)

const casesFrom = (text, dirs) =>
  [...parseCaseHeadings(text), ...linkedCaseFiles(text).flatMap((rel) => {
    const abs = dirs.map((d) => join(d, rel)).find((p) => existsSync(p))
    return abs ? parseCaseHeadings(tryRead(abs, rel).text ?? '') : []
  })]
const unique = (cases) => cases.filter((c, i) => cases.findIndex((o) => o.id === c.id) === i)

// `draft.frozen.json` (schema qa-test-plan-frozen-draft/v1), read once: id-only cases (matched by
// id) and the raw `provenance.kind`, which buildPlanRows validates.
const readFrozenJson = (dir, folderRef) => {
  const ref = `${folderRef}/draft.frozen.json`
  const json = tryJson(join(dir, 'draft.frozen.json'), ref)
  const ids = Array.isArray(json.value?.caseIds) ? json.value.caseIds.filter((id) => typeof id === 'string' && id) : []
  return { ref, hash: json.hash ?? null, cases: unique(ids.map((id) => ({ id, title: null }))), provenance: json.value?.provenance?.kind ?? null, quarantine: quarantined(json) }
}

// The write-once freeze is authoritative: its markdown cases, else its JSON ids, else FROZEN_DRAFT_EMPTY.
// `frozen: true` tells buildPlanRows to match its TC ids by id only (decision 1).
const findFrozenDraft = (dir, folderRef) => {
  const ref = `${folderRef}/draft.frozen.md`
  const frozen = tryRead(join(dir, 'draft.frozen.md'), ref)
  const json = readFrozenJson(dir, folderRef)
  const cases = frozen.text ? unique(casesFrom(frozen.text, [dir])) : []
  const seen = [...quarantined(frozen), ...json.quarantine]
  const found = { quarantine: seen, freezeProvenance: json.provenance }
  if (cases.length) return { ...found, draft: { ref, dir: '.', hash: frozen.hash, cases, frozen: true } }
  if (json.cases.length) return { ...found, draft: { ref: json.ref, dir: '.', hash: json.hash, cases: json.cases, frozen: true } }
  return { ...found, draft: null, quarantine: [...seen, { ref: folderRef, reason: 'FROZEN_DRAFT_EMPTY', detail: null }] }
}

// Before the freeze existed: the earliest `detailed-*/main-draft.md`, else a `detailed-drafts/` folder.
const findLegacyDraft = (dir, folderRef) => {
  const main = subdirs(dir).find((d) => /^detailed-\d/.test(d) && existsSync(join(dir, d, 'main-draft.md')))
  if (main) {
    const read = tryRead(join(dir, main, 'main-draft.md'), `${folderRef}/${main}/main-draft.md`)
    return read.text ? { ref: `${folderRef}/${main}/main-draft.md`, dir: main, hash: read.hash, cases: unique(casesFrom(read.text, [join(dir, main), dir])) } : null
  }
  if (!subdirs(dir).includes('detailed-drafts')) return null
  const files = readdirSync(join(dir, 'detailed-drafts')).filter((f) => f.endsWith('.md')).sort()
  const cases = files.flatMap((f) => parseCaseHeadings(tryRead(join(dir, 'detailed-drafts', f), f).text ?? ''))
  return { ref: `${folderRef}/detailed-drafts`, dir: 'detailed-drafts', hash: null, cases: unique(cases) }
}

// The frozen AI draft: qa-test-plan's write-once `draft.frozen.md` (2026-11-14) when present, else
// the legacy draft. → { draft | null, quarantine }.
const findDraft = (dir, folderRef) =>
  existsSync(join(dir, 'draft.frozen.md')) ? findFrozenDraft(dir, folderRef) : { draft: findLegacyDraft(dir, folderRef), quarantine: [] }

const readPlanFolder = (root, folder, readAt) => {
  const dir = join(root, folder)
  const ref = `qa-test-plan/${folder}`
  const plan = tryRead(join(dir, 'test-plan.md'), `${ref}/test-plan.md`)
  const revision = tryJson(join(dir, 'CURRENT-REVISION.json'), `${ref}/CURRENT-REVISION.json`)
  const skeleton = tryJson(join(dir, 'skeleton-approval.json'), `${ref}/skeleton-approval.json`)
  const { draft, quarantine: draftQuarantine, freezeProvenance = null } = findDraft(dir, ref)
  const built = buildPlanRows({
    freezeProvenance,
    folder, plan: plan.text ? { ref: `${ref}/test-plan.md`, hash: plan.hash, text: plan.text } : null,
    currentRevision: revision.value ?? null, skeletonApproval: skeleton.value ?? null,
    approvedCases: plan.text ? unique(casesFrom(plan.text, [dir])) : null,
    draft: draft?.cases.length ? draft : null, fallbackDate: dayOf(plan.text ? join(dir, 'test-plan.md') : dir),
  }, readAt)
  return { ...built, quarantine: [...quarantined(plan, revision, skeleton), ...draftQuarantine, ...built.quarantine] }
}

const readPlans = (root, readAt) => {
  const results = subdirs(root).map((folder) => readPlanFolder(root, folder, readAt))
  const rows = results.flatMap((r) => r.rows)
  return {
    rows, quarantine: results.flatMap((r) => r.quarantine), itemsRead: results.length,
    notes: { folders: results.length, noFrozenDraft: results.filter((r) => r.noFrozenDraft).length },
  }
}

// A run folder with no test-results.md is an older format, noted in Data coverage (SPEC-data-accuracy A8).
const runSkip = (root, skipped) => {
  if (/\(ENOENT\)/.test(skipped.error)) return { warning: { ref: `qa-test-run/${dirname(skipped.sourcePath)}`, reason: 'RUN_FORMAT_UNREAD' } }
  return { quarantine: { ref: `qa-test-run/${skipped.sourcePath}`, reason: 'RUN_UNPARSEABLE', detail: skipped.error.replaceAll(`${root}/`, '') } }
}

const buildRun = (root, run, readAt) => {
  const results = tryRead(join(root, run.sourcePath), run.sourcePath)
  const issueFiles = readRunIssueFiles(join(root, dirname(run.sourcePath)))
  return buildRunRows(run, { readAt, hash: results.hash ?? null, issueFiles })
}

const readTestRuns = async (root, readAt) => {
  const { runs, skipped } = await readRunsInWindow(root)
  const built = runs.map((run) => buildRun(root, run, readAt))
  const skips = skipped.map((s) => runSkip(root, s))
  const rows = built.flatMap((b) => [b.runRow, ...b.rows])
  const formatWarnings = skips.map((s) => s.warning).filter(Boolean)
  return {
    rows, quarantine: [...skips.map((s) => s.quarantine).filter(Boolean), ...built.flatMap((b) => b.quarantine)],
    warnings: [...formatWarnings, ...built.flatMap((b) => b.warnings)], itemsRead: runs.length, runs: built.map((b) => b.run),
    notes: { runFolders: runs.length + skipped.length, parsed: runs.length, noResultsFile: formatWarnings.length, findings: built.flatMap((b) => b.rows).length, issuesNotProduct: built.reduce((n, b) => n + b.notProduct, 0) },
  }
}

const RUN_FILES = { run: 'run.json', pr: 'pr.json', contract: 'ledger/automation_contract.json', authorReceipt: 'author_spawn_receipt.json.dispatch-receipt.json', analyzeReceipt: 'ledger/automation_contract.draft.json.dispatch-receipt.json' }

const readAuthorRun = (root, key, runId, opts) => {
  const dir = join(root, key, 'runs', runId)
  const ref = `qa-wdio-author/${key}/runs/${runId}`
  const task = tryJson(join(dir, 'task.json'), `${ref}/task.json`)
  if (task.missing) return { noTask: true }
  if (task.quarantine) return { quarantine: [task.quarantine] }
  const reads = Object.fromEntries(Object.entries(RUN_FILES).map(([name, rel]) => [name, tryJson(join(dir, rel), `${ref}/${rel}`)]))
  const values = Object.fromEntries(Object.entries(reads).map(([name, r]) => [name, r.value ?? null]))
  const out = buildAuthorRow({ key, runId, task: task.value, ...values, ref: `${ref}/task.json`, hash: task.hash }, opts)
  return { ...out, read: true, quarantine: [...quarantined(...Object.values(reads)), ...(out.quarantine ? [out.quarantine] : [])] }
}

const readAuthors = (root, opts) => {
  const keys = subdirs(root)
  const results = keys.filter((k) => JIRA_FOLDER.test(k)).flatMap((key) => subdirs(join(root, key, 'runs')).map((runId) => readAuthorRun(root, key, runId, opts)))
  const { rows, duplicates } = dedupeAuthorRows(results.map((r) => r.row).filter(Boolean))
  const count = (pred) => results.filter(pred).length
  return {
    rows: [...rows].sort((a, b) => a.id.localeCompare(b.id)), quarantine: results.flatMap((r) => r.quarantine ?? []), itemsRead: count((r) => r.read),
    notes: { runFolders: results.length, beforeCutoff: count((r) => r.skipped === 'BEFORE_CUTOFF'), noTaskFile: count((r) => r.noTask), nonKeyFolders: keys.filter((k) => !JIRA_FOLDER.test(k)).length, duplicates },
  }
}

const EMPTY = { rows: [], quarantine: [], itemsRead: 0, notes: {}, runs: [] }

const receiptOf = (sourceId, root, out, startedAt) => ({
  sourceId, startedAt, finishedAt: new Date().toISOString(),
  status: !existsSync(root) ? 'unavailable' : out.quarantine.length ? 'partial' : 'ok',
  itemsRead: out.itemsRead, itemsExpected: null, quarantined: out.quarantine, warnings: out.warnings ?? [], error: null,
})

const guarded = async (root, read) => (existsSync(root) ? read() : EMPTY)

export const readSkillRuns = async ({ outputRoot, readAt = new Date().toISOString(), cutoff = '2026-10-01' }) => {
  const startedAt = new Date().toISOString()
  const roots = { plan: join(outputRoot, 'qa-test-plan'), run: join(outputRoot, 'qa-test-run'), author: join(outputRoot, 'qa-wdio-author'), explore: join(outputRoot, 'qa-test-explore') }
  const plans = await guarded(roots.plan, () => readPlans(roots.plan, readAt))
  const runs = await guarded(roots.run, () => readTestRuns(roots.run, readAt))
  const authors = await guarded(roots.author, () => readAuthors(roots.author, { readAt, cutoff }))
  const explores = await guarded(roots.explore, () => readExploreRuns(roots.explore, readAt))
  return {
    rows: [...plans.rows, ...runs.rows, ...authors.rows, ...explores.rows],
    quarantine: [...plans.quarantine, ...runs.quarantine, ...authors.quarantine, ...explores.quarantine],
    receipts: [receiptOf('qa-test-plan', roots.plan, plans, startedAt), receiptOf('qa-test-run', roots.run, runs, startedAt), receiptOf('qa-wdio-author', roots.author, authors, startedAt), receiptOf('qa-test-explore', roots.explore, explores, startedAt)],
    notes: { noFrozenDraft: plans.notes.noFrozenDraft ?? 0, runs: runs.runs ?? [], testPlan: plans.notes, testRun: runs.notes, author: authors.notes, explore: explores.notes, cutoff },
  }
}
