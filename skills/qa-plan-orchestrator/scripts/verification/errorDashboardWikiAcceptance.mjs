#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BCIN9016 = Object.freeze({
  skill: 'qa-plan-orchestrator',
  feature: 'BCIN-9016',
  runId: '20260812T120940Z-0ec41740',
})
export const BCIN9122 = Object.freeze({
  skill: 'qa-plan-orchestrator',
  feature: 'BCIN-9122',
  runId: '20260812T071804Z-4df3b0f7',
})
export const WIKI_SNAPSHOT_PATH = 'context/wiki_article_BCIN-9122.md'

const TRACE_SOURCES = new Set(['trace', 'cost+trace'])
const OWNED_ORIGINS = new Set(['declared', 'producer-attributed'])
const TERMINAL = new Set([
  'closed', 'closed_clean', 'closed_recovered', 'closed_with_recorded_errors',
  'failed', 'paused',
])

const failure = (id, detail) => ({ id, detail })
const unwrap = (payload) => payload?.detail ?? payload ?? {}
const list = (value) => (Array.isArray(value) ? value : [])
const phasesOf = (detail) => list(detail.phases)
const artifactsOf = (detail) => list(detail.artifacts)
const phaseOf = (detail, stage) => phasesOf(detail).find((row) => row.stage === stage) ?? null
const wikiOf = (detail) => detail.run?.wiki_generation ?? detail.wiki_generation ?? null
const attemptsOf = (phase) => list(phase?.attempts)
const relPathOf = (row) => row?.rel_path || null

const isNotRun = (phase) => {
  const disposition = String(phase?.disposition ?? phase?.outcome ?? '').toLowerCase()
  const label = String(phase?.disposition_label ?? '').toLowerCase()
  return disposition === 'not_run' || disposition === 'not run' || label.includes('not run')
}

const isTerminal = (phase) => {
  const disposition = String(phase?.disposition ?? phase?.outcome ?? '').toLowerCase()
  return TERMINAL.has(disposition) || disposition.startsWith('closed')
}

const isExecuted = (phase) => {
  if (!phase || isNotRun(phase)) return false
  return phase.ran === true || attemptsOf(phase).length > 0
}

const executedFailure = (id, phase, stage) => (
  isExecuted(phase) ? [] : [failure(id, `${stage} disposition=${phase?.disposition ?? 'missing'}`)]
)

const terminalFailure = (id, phase, stage) => (
  isTerminal(phase) ? [] : [failure(id, `${stage} disposition=${phase?.disposition ?? 'missing'}`)]
)

function lifecycleFailures(detail) {
  const bad = ['phase6', 'phase7'].flatMap((stage) => (
    attemptsOf(phaseOf(detail, stage)).filter((row) => !TRACE_SOURCES.has(row.lifecycle_source))
      .map((row) => `${stage}::${row.attempt ?? '?'} source=${row.lifecycle_source ?? 'missing'}`)
  ))
  return bad.length === 0 ? [] : [failure('bcin9016-lifecycle-source', bad.join(', '))]
}

function duplicateAttemptFailures(detail) {
  const bad = ['phase6', 'phase7'].flatMap((stage) => {
    const keys = attemptsOf(phaseOf(detail, stage)).map((row) => row.key ?? `${stage}::${row.attempt}`)
    return keys.filter((key, index) => keys.indexOf(key) !== index)
  })
  return bad.length === 0 ? [] : [failure('bcin9016-duplicate-attempts', bad.join(', '))]
}

function bcin9016Failures(detail) {
  const phase6 = phaseOf(detail, 'phase6')
  const phase7 = phaseOf(detail, 'phase7')
  return [
    ...executedFailure('bcin9016-phase6-executed', phase6, 'phase6'),
    ...executedFailure('bcin9016-phase7-executed', phase7, 'phase7'),
    ...terminalFailure('bcin9016-phase6-terminal', phase6, 'phase6'),
    ...terminalFailure('bcin9016-phase7-terminal', phase7, 'phase7'),
    ...lifecycleFailures(detail),
    ...duplicateAttemptFailures(detail),
  ]
}

function undeclaredCount(detail) {
  if (typeof detail.artifact_totals?.undeclared === 'number') return detail.artifact_totals.undeclared
  return artifactsOf(detail).filter((row) => row.origin === 'undeclared').length
}

function snapshotIsOpenable(detail) {
  const path = wikiOf(detail)?.article_snapshot_path
  if (path !== WIKI_SNAPSHOT_PATH) return false
  const row = artifactsOf(detail).find((artifact) => relPathOf(artifact) === WIKI_SNAPSHOT_PATH)
  return row?.present === true && row.missing !== true
}

function recoveryProducerFailures(detail) {
  const rows = artifactsOf(detail).filter((row) => String(relPathOf(row) ?? row.path ?? '').includes('context/recovery/'))
  const bad = rows.filter((row) => (
    !OWNED_ORIGINS.has(row.origin) || !list(row.touched_by).some((touch) => touch.key)
  )).map((row) => `${relPathOf(row) ?? row.path} origin=${row.origin ?? 'missing'}`)
  return bad.length === 0 ? [] : [failure('bcin9122-recovery-producers', bad.join(', '))]
}

function bcin9122Failures(detail) {
  const wiki = wikiOf(detail)
  const undeclared = undeclaredCount(detail)
  return [
    ...(undeclared === 0 ? [] : [failure('bcin9122-undeclared', `undeclared=${undeclared}`)]),
    ...terminalFailure('bcin9122-phase7-terminal', phaseOf(detail, 'phase7'), 'phase7'),
    ...(wiki?.status === 'compiled' ? [] : [failure('bcin9122-wiki-compiled', `status=${wiki?.status ?? 'missing'}`)]),
    ...(snapshotIsOpenable(detail) ? [] : [failure('bcin9122-wiki-snapshot', `path=${wiki?.article_snapshot_path ?? 'missing'}`)]),
    ...(wiki?.recovered_from_legacy_pending === true
      ? [] : [failure('bcin9122-legacy-recovery', `recovered_from_legacy_pending=${wiki?.recovered_from_legacy_pending}`)]),
    ...recoveryProducerFailures(detail),
  ]
}

export function verifyErrorDashboardWikiAcceptance({ bcin9016, bcin9122 } = {}) {
  const failures = [...bcin9016Failures(unwrap(bcin9016)), ...bcin9122Failures(unwrap(bcin9122))]
  return { ok: failures.length === 0, failures }
}

const parseArgs = (argv) => argv.reduce((opts, value, index) => (
  value === '--base-url' ? { ...opts, baseUrl: argv[index + 1] }
    : value === '--output' ? { ...opts, output: argv[index + 1] }
      : opts
), {})

async function fetchRun(baseUrl, spec) {
  const url = `${String(baseUrl).replace(/\/$/, '')}/api/run/${spec.skill}/${spec.feature}/${spec.runId}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${url}`)
  return response.json()
}

async function main(argv) {
  const opts = parseArgs(argv)
  if (!opts.baseUrl || !opts.output) {
    throw new Error('Usage: node errorDashboardWikiAcceptance.mjs --base-url <url> --output <path>')
  }
  const result = verifyErrorDashboardWikiAcceptance({
    bcin9016: await fetchRun(opts.baseUrl, BCIN9016),
    bcin9122: await fetchRun(opts.baseUrl, BCIN9122),
  })
  const output = resolve(opts.output)
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`)
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  process.exitCode = result.ok ? 0 : 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
