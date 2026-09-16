import { createHash } from 'node:crypto'
import { basename, dirname } from 'node:path'
import { parseRunId } from '../../../../../lib/run-trace/runId.mjs'

export const INVALIDATION_STATES = Object.freeze(['active', 'invalidated', 'invalidated_legacy'])

export const INVALIDATION_SOURCES = Object.freeze([
  'marker', 'task_status', 'invalidated_md', 'run_flag', 'task_flag',
  'status_note', 'moved_md', 'dir_name', 'renamed_run_dir',
])

const ACTIVE = Object.freeze({
  state: 'active', source: null, detail: null, invalidated_at: null, original_run_id: null,
})

function classified({ state, source, detail = null, invalidated_at = null, original_run_id = null }) {
  return { state, source, detail, invalidated_at, original_run_id }
}

function isPlainObject(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

function firstLine(text) {
  const trimmed = String(text ?? '').trim()
  if (!trimmed) return null
  return trimmed.split(/\r?\n/, 1)[0]
}

export function buildInvalidationMarker({ reasonBytes, reasonFile, at }) {
  const text = Buffer.isBuffer(reasonBytes) ? reasonBytes.toString('utf8') : String(reasonBytes ?? '')
  const reason = text.trim()
  if (reason === '') throw new Error('REASON_EMPTY')
  return {
    at,
    reason,
    sha256: createHash('sha256').update(reasonBytes).digest('hex'),
    reason_file: basename(reasonFile),
  }
}

export function applyInvalidation({ run, task, marker }) {
  return {
    run: { ...run, invalidated: marker, finalized_at: run.finalized_at ?? marker.at },
    task: { ...task, status: 'invalidated', invalidated_at: marker.at },
    stampedFinalizedAt: run.finalized_at == null,
  }
}

export function renderInvalidatedMd(marker) {
  return [
    '# Run invalidated',
    '',
    `- Invalidated at: ${marker.at}`,
    `- Reason file: ${marker.reason_file} (sha256 ${marker.sha256})`,
    '',
    'Reason:',
    '',
    marker.reason,
    '',
    'Do not resume, continue, or reuse this run. `--resume`, `--continue` and `--reuse-plan-from` refuse it with `source_invalidated`. The directory was left in place; nothing was moved or deleted.',
    '',
  ].join('\n')
}

export function invalidationMarkerNames(entries) {
  return (entries ?? []).filter((name) => (
    name === 'INVALIDATED.md' || name === 'MOVED.md' || name.startsWith('invalidated-')
  ))
}

export function runsLayoutOf(runDir) {
  const dirName = basename(runDir)
  const underRuns = basename(dirname(runDir)) === 'runs'
  return { dirName, underRuns, featureRoot: underRuns ? dirname(dirname(runDir)) : null }
}

export function originalRunIdFromBinding(strategyTestRunDir) {
  if (typeof strategyTestRunDir !== 'string') return null
  const marker = '/runs/'
  const index = strategyTestRunDir.lastIndexOf(marker)
  if (index === -1) return null
  const segment = strategyTestRunDir.slice(index + marker.length).split('/')[0]
  return segment || null
}

function markerMatch(run) {
  if (!isPlainObject(run?.invalidated)) return null
  const marker = run.invalidated
  const detail = marker.sha256 == null ? 'marker without sha256' : firstLine(marker.reason)
  return classified({
    state: 'invalidated',
    source: 'marker',
    detail,
    invalidated_at: marker.at ?? null,
  })
}

function renamedRunDirMatch({ run, dirName, underRuns }) {
  if (!underRuns || parseRunId(dirName) !== null) return null
  const original = originalRunIdFromBinding(run?.strategy_test_run_dir)
  if (original == null || parseRunId(original) === null || original === dirName) return null
  return classified({
    state: 'invalidated_legacy',
    source: 'renamed_run_dir',
    detail: `renamed from ${original}`,
    original_run_id: original,
  })
}

export function classifyRunInvalidation({ run, task, entryNames = [], dirName = null, underRuns = false } = {}) {
  const names = entryNames ?? []
  return markerMatch(run)
    ?? (task?.status === 'invalidated'
      ? classified({
        state: 'invalidated', source: 'task_status', detail: 'task.status invalidated',
        invalidated_at: task.invalidated_at ?? null,
      })
      : null)
    ?? (names.includes('INVALIDATED.md')
      ? classified({ state: 'invalidated', source: 'invalidated_md', detail: 'INVALIDATED.md' })
      : null)
    ?? (run?.invalidated === true || (typeof run?.invalidated_reason === 'string' && run.invalidated_reason !== '')
      ? classified({
        state: 'invalidated_legacy', source: 'run_flag',
        detail: firstLine(run.invalidated_reason) ?? 'run.invalidated',
      })
      : null)
    ?? (task?.invalidated === true
      ? classified({ state: 'invalidated_legacy', source: 'task_flag', detail: 'task.invalidated' })
      : null)
    ?? (/invalid/i.test(task?.status_note ?? '')
      ? classified({ state: 'invalidated_legacy', source: 'status_note', detail: task.status_note })
      : null)
    ?? (names.includes('MOVED.md') || names.some((name) => name.startsWith('invalidated-review-'))
      ? classified({
        state: 'invalidated_legacy', source: 'moved_md',
        detail: names.includes('MOVED.md') ? 'MOVED.md' : names.find((name) => name.startsWith('invalidated-review-')),
      })
      : null)
    ?? (typeof dirName === 'string' && dirName.startsWith('invalidated-')
      ? classified({ state: 'invalidated_legacy', source: 'dir_name', detail: dirName })
      : null)
    ?? renamedRunDirMatch({ run, dirName, underRuns })
    ?? ACTIVE
}

export function invalidatedRunMessage({ runDir, classification }) {
  const source = classification?.source ?? 'unknown'
  const detail = classification?.detail ?? ''
  return `RUN_REFUSED (source_invalidated): ${runDir} is invalidated (${source}: ${detail}). Do not resume, continue, or reuse this run; start a fresh run with --qa-plan.`
}
