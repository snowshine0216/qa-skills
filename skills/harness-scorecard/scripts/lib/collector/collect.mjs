// `collect [--sources fixjobs,skills,jira,github,usage,areview,formal,taskmetrics,delivery] [--release <r>] [--refresh]` — read
// every source, settle the rows in memory, then write them to the ledger in one transaction.
// `--release` reads one tracked release of the delivery source (refused, RELEASE_NEEDS_DELIVERY, when the sources leave delivery out); `--refresh` reads frozen releases too. `--root` (the retired Grok bots' qa-runs
// folder) is still accepted so old invocations keep working; nothing reads it.
// Single-flight: a second concurrent collect is refused with COLLECT_RUNNING (never waits).
import { existsSync } from 'node:fs'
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
import { loadDeliveryInputs } from '../readers/delivery/inputsRead.mjs'
import { releaseArgError } from '../readers/delivery/plan.mjs'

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

const writeLedger = (paths, { rows, receipts, seen }, readAt) => {
  const { valid, rejected } = partition(rows)
  const folded = foldRejected(receipts, rejected)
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

const collectOnce = async (paths, { sources, claudeProjectsRoot, codexSessionsRoot, delivery }, readAt) => {
  const asOf = shanghaiDay(readAt)
  const state = storedState(paths)
  const cachePath = join(paths.dir, 'cache', 'github.json')
  const githubCache = sources.has('github') ? loadGithubCache(cachePath) : null
  const seenKeys = [...state.seen].filter(([, p]) => TRACKED.includes(p)).map(([k]) => k)
  const storedDefectKeys = state.defects.map((r) => r.id.slice('defect:'.length))
  const out = await runReaders({ paths, readAt, asOf, sources, seenKeys, storedDefectKeys, storedRows: state.latest, githubCache, claudeProjectsRoot, codexSessionsRoot, delivery })
  const fresh = githubComplete(out.receipts)
  const prs = fresh ? mergePrs(githubCache?.prs, out.prs) : githubCache?.prs ?? []
  const evidence = { ...(githubCache?.defectEvidence ?? {}), ...out.defectEvidence }
  const carried = carriedRows(state.latest, readSources(sources, out.receipts, RECEIPT_IDS))
  const rows = settle({ rows: mergeArchived(keepStoredRunCost(out.rows, state.latest), state.defects), prs, defectEvidence: evidenceCounts(evidence), runs: out.runs, asOf, readAt, carried })
  const written = writeLedger(paths, { rows, receipts: out.receipts, seen: seenUpdates(state.seen, out.seenObservations, readAt) }, readAt)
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

const OPTIONS = { root: { type: 'string' }, sources: { type: 'string', default: ALL_SOURCES.join(',') }, release: { type: 'string' }, refresh: { type: 'boolean', default: false } }

// The delivery source's config and tracked releases are read here, at the edge, only when needed.
// The PR cache lives under the data dir (SPEC-feature-delivery §3): output/harness-scorecard/cache/delivery-prs.json.
const deliveryContext = (paths, sources, values, { deliveryConfigPath, jiraScriptPath, jiraRun, deliveryGh = {} }) => {
  if (!sources.has('delivery')) return null
  const inputs = loadDeliveryInputs({ configPath: deliveryConfigPath, dataDir: paths.dir })
  return {
    inputs, only: values.release ?? null, refresh: values.refresh, jira: { scriptPath: jiraScriptPath, run: jiraRun },
    gh: deliveryGh, cachePath: join(paths.dir, 'cache', 'delivery-prs.json'),
  }
}

// deps.claudeProjectsRoot / deps.codexSessionsRoot point the usage source at other Claude
// projects / Codex sessions roots; deps.deliveryConfigPath / jiraScriptPath / jiraRun point the
// delivery source at another config and Jira seam, deps.deliveryGh ({ run, now, sleep }) at another gh
// runner and pacer clock (tests).
export const collectCommand = async (paths, args, { now = () => new Date().toISOString(), claudeProjectsRoot, codexSessionsRoot, ...deps } = {}) => {
  const { values } = parseArgs({ args, options: OPTIONS })
  const sources = parseSources(values.sources)
  if (!sources.size) return { exitCode: 1, error: 'NO_SOURCES', allowed: ALL_SOURCES }
  // N1: --release names a delivery release; without the delivery source it would read nothing it names.
  if (values.release !== undefined && !sources.has('delivery')) return { exitCode: 1, error: 'RELEASE_NEEDS_DELIVERY', release: values.release }
  const delivery = deliveryContext(paths, sources, values, deps)
  const releaseError = delivery && releaseArgError(values.release, delivery.inputs)
  if (releaseError) return { exitCode: 1, error: releaseError, release: values.release }
  const mutex = createProcessMutex(paths.dir, 'collect', { lockAttempts: 1, retryMs: 1, busyLabel: 'collect' })
  try {
    return await mutex.run(async () => {
      const readAt = now()
      return { ...summarize(await collectOnce(paths, { sources, claudeProjectsRoot, codexSessionsRoot, delivery }, readAt)), sources: [...sources], readAt }
    })
  } catch (error) {
    if (/collect is busy/.test(error.message)) return { exitCode: 1, error: 'COLLECT_RUNNING' }
    throw error
  }
}
