/**
 * Experiment state: opaque grader ids, AB/BA order, digests, dispatch receipts.
 * Opaque id map is never sent to the grader — only opaqueCaseId reaches projection.
 */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const digestText = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex')

export function buildExecutionSchedule({ fixtures, counterbalance }) {
  const schedule = []
  let order = 0
  for (const fixture of fixtures) {
    for (const [repKey, arms] of Object.entries(counterbalance)) {
      const repetition = Number(repKey)
      for (const arm of arms) {
        order += 1
        const executionId = `${fixture.id}-r${repetition}-${arm}`
        schedule.push({
          execution_id: executionId,
          fixture_id: fixture.id,
          fixture_digest: fixture.fixture_digest,
          repetition,
          arm,
          order,
          opaque_case_id: null,
          status: 'pending',
          run_dir: null,
          pending_dispatch: null,
          dispatch_receipts: [],
          metrics: null,
          quality: null,
          invalid: false,
          invalid_reason: null,
        })
      }
    }
  }
  return schedule
}

export function assignOpaqueCaseIds(schedule, { createId = () => randomUUID() } = {}) {
  const opaqueToExecution = {}
  const next = schedule.map((row) => {
    if (row.opaque_case_id) {
      opaqueToExecution[row.opaque_case_id] = row.execution_id
      return row
    }
    const opaque = createId()
    opaqueToExecution[opaque] = row.execution_id
    return { ...row, opaque_case_id: opaque }
  })
  return { schedule: next, opaqueToExecution }
}

export function createExperimentState({
  experimentId,
  fixtures,
  counterbalance,
  digests,
  createId,
}) {
  const { schedule, opaqueToExecution } = assignOpaqueCaseIds(
    buildExecutionSchedule({ fixtures, counterbalance }),
    { createId },
  )
  return {
    schema_version: '1.0.0',
    experiment_id: experimentId,
    created_at: new Date().toISOString(),
    digests: { ...digests },
    fixtures: fixtures.map((f) => ({
      id: f.id,
      fixture_digest: f.fixture_digest,
      path: f.path,
    })),
    opaque_to_execution: opaqueToExecution,
    schedule,
    status: 'prepared',
  }
}

export function nextPendingExecution(state) {
  return state.schedule.find((row) => row.status === 'pending' || row.status === 'running') || null
}

export function markDispatch(state, executionId, receipt) {
  return {
    ...state,
    schedule: state.schedule.map((row) => {
      if (row.execution_id !== executionId) return row
      return {
        ...row,
        status: 'running',
        pending_dispatch: receipt,
        dispatch_receipts: [...row.dispatch_receipts, receipt],
      }
    }),
  }
}

export function completeExecution(state, executionId, result) {
  return {
    ...state,
    schedule: state.schedule.map((row) => {
      if (row.execution_id !== executionId) return row
      return {
        ...row,
        status: result.invalid ? 'invalid' : 'complete',
        pending_dispatch: null,
        metrics: result.metrics ?? row.metrics,
        quality: result.quality ?? row.quality,
        invalid: Boolean(result.invalid),
        invalid_reason: result.invalid_reason ?? null,
        halt_reason: result.halt_reason ?? null,
        run_dir: result.run_dir ?? row.run_dir,
      }
    }),
  }
}

export function experimentComplete(state) {
  return state.schedule.every((row) => row.status === 'complete' || row.status === 'invalid')
}

export async function writeExperimentState(path, state) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  return state
}

export async function readExperimentState(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

export function codeDigestFromFiles(fileContentsByPath) {
  const rows = Object.keys(fileContentsByPath).sort()
    .map((path) => `${path}:${digestText(fileContentsByPath[path])}`)
  return digestText(rows.join('\n'))
}

export function statePathFor(experimentRoot) {
  return join(experimentRoot, 'experiment_state.json')
}
