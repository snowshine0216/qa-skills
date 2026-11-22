// `collect [--root <qa-runs>] [--sources grok,fixjobs,skills,jira,github,usage,areview]` — read every source,
// settle the rows in memory, then write them to the ledger in one transaction.
// Single-flight: a second concurrent collect is refused with COLLECT_RUNNING (never waits).
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { openStore } from '../ledger/store.mjs'
import { validateRow } from '../ledger/schema.mjs'
import { settle } from './settle/index.mjs'
import { ALL_SOURCES, runReaders } from './sources.mjs'
import { RECEIPT_IDS, receiptOfKind, retireFamilies } from './families.mjs'
import { carriedRows, evidenceCounts, keepStoredRunCost, mergeArchived, readSources, seenUpdates } from './merge.mjs'
import { loadGithubCache, mergePrs, saveGithubCache } from './githubCache.mjs'

const COMPLETE = ['ok', 'partial']
const TRACKED = ['listed', 'gone', 'archived']
const shanghaiDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(iso))

// Rows that fail validation become quarantine entries of the receipt that produced them. Pure.
export const foldRejected = (receipts, rejected) =>
  receipts.map((receipt) => {
    const mine = rejected.filter((r) => receiptOfKind(r.source?.kind) === receipt.sourceId)
    if (!mine.length) return receipt
    const entries = mine.map((r) => ({ ref: r.source?.ref ?? r.id, reason: 'INVALID_ROW', detail: r.errors.map((e) => `${e.field}:${e.code}`).join(', ') }))
    return { ...receipt, status: 'partial', quarantined: [...receipt.quarantined, ...entries] }
  })

const partition = (rows) => rows.reduce((acc, row) => {
  const check = validateRow(row)
  return check.ok ? { ...acc, valid: [...acc.valid, row] } : { ...acc, rejected: [...acc.rejected, { id: row?.id ?? null, source: row?.source ?? null, errors: check.errors }] }
}, { valid: [], rejected: [] })

const storedState = (paths) => {
  if (!existsSync(paths.store)) return { seen: new Map(), defects: [], latest: [] }
  const store = openStore(paths.store)
  try {
    const latest = store.latestRows()
    return { seen: new Map(store.seenKeys().map((s) => [s.key, s.presence])), defects: latest.filter((r) => r.lane === 'defect'), latest }
  } finally {
    store.close()
  }
}

const writeLedger = (paths, { rows, receipts, jiraKeyCandidates, seen }, readAt) => {
  const { valid, rejected } = partition(rows)
  const folded = foldRejected(receipts, rejected).map((r) => (r.sourceId === 'grok-hand-report' ? { ...r, jiraKeyCandidates } : r))
  const store = openStore(paths.store)
  try {
    const appended = store.appendRows(valid, readAt, { receipts: folded, retireMissing: retireFamilies(folded) })
    seen.forEach((s) => store.appendSeenKey(s))
    return { ...appended, rejected, receipts: folded, seenUpdates: seen.length }
  } finally {
    store.close()
  }
}

const githubComplete = (receipts) => receipts.some((r) => r.sourceId === 'github' && COMPLETE.includes(r.status))

const collectOnce = async (paths, { qaRuns, sources, claudeProjectsRoot, codexSessionsRoot }, readAt) => {
  const asOf = shanghaiDay(readAt)
  const state = storedState(paths)
  const cachePath = join(paths.dir, 'cache', 'github.json')
  const githubCache = sources.has('github') ? loadGithubCache(cachePath) : null
  const seenKeys = [...state.seen].filter(([, p]) => TRACKED.includes(p)).map(([k]) => k)
  const storedDefectKeys = state.defects.map((r) => r.id.slice('defect:'.length))
  const out = await runReaders({ paths, qaRuns, readAt, asOf, sources, seenKeys, storedDefectKeys, storedRows: state.latest, githubCache, claudeProjectsRoot, codexSessionsRoot })
  const fresh = githubComplete(out.receipts)
  const prs = fresh ? mergePrs(githubCache?.prs, out.prs) : githubCache?.prs ?? []
  const evidence = { ...(githubCache?.defectEvidence ?? {}), ...out.defectEvidence }
  const carried = carriedRows(state.latest, readSources(sources, out.receipts, RECEIPT_IDS))
  const rows = settle({ rows: mergeArchived(keepStoredRunCost(out.rows, state.latest), state.defects), prs, defectEvidence: evidenceCounts(evidence), runs: out.runs, asOf, readAt, carried })
  const written = writeLedger(paths, { rows, receipts: out.receipts, jiraKeyCandidates: out.jiraKeyCandidates, seen: seenUpdates(state.seen, out.seenObservations, readAt) }, readAt)
  if (fresh) saveGithubCache(cachePath, { lastSuccessAt: readAt, prs, defectEvidence: evidence })
  return { written, out }
}

const summarize = ({ written, out }) => ({
  exitCode: written.rejected.length ? 1 : 0,
  written: written.written,
  unchanged: written.unchanged,
  retired: written.retired,
  rejected: written.rejected.length,
  rejectedSample: written.rejected.slice(0, 20),
  quarantined: out.quarantine.length,
  seenUpdates: written.seenUpdates,
  receipts: written.receipts.map((r) => ({ sourceId: r.sourceId, status: r.status, itemsRead: r.itemsRead })),
  notes: out.notes,
})

const parseSources = (text) => new Set(String(text).split(',').map((s) => s.trim()).filter((s) => ALL_SOURCES.includes(s)))

// deps.claudeProjectsRoot / deps.codexSessionsRoot point the usage source at other Claude
// projects / Codex sessions roots (tests).
export const collectCommand = async (paths, args, { now = () => new Date().toISOString(), claudeProjectsRoot, codexSessionsRoot } = {}) => {
  const { values } = parseArgs({ args, options: { root: { type: 'string', default: join(homedir(), 'Work', 'qa-runs') }, sources: { type: 'string', default: ALL_SOURCES.join(',') } } })
  const sources = parseSources(values.sources)
  if (!sources.size) return { exitCode: 1, error: 'NO_SOURCES', allowed: ALL_SOURCES }
  if (sources.has('grok') && !existsSync(values.root)) return { exitCode: 2, error: 'ROOT_NOT_FOUND', root: values.root }
  const mutex = createProcessMutex(paths.dir, 'collect', { lockAttempts: 1, retryMs: 1, busyLabel: 'collect' })
  try {
    return await mutex.run(async () => {
      const readAt = now()
      return { ...summarize(await collectOnce(paths, { qaRuns: values.root, sources, claudeProjectsRoot, codexSessionsRoot }, readAt)), root: values.root, sources: [...sources], readAt }
    })
  } catch (error) {
    if (/collect is busy/.test(error.message)) return { exitCode: 1, error: 'COLLECT_RUNNING' }
    throw error
  }
}
