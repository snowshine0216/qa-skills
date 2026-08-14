import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireProjectionLease } from '../journal/lease.mjs'
import { createVersionBundle } from '../version-bundle.mjs'
import { sha256 } from '../sha256.mjs'
import { PHASE_ORDER } from './phase-manifest.mjs'
import { acquireRunLease } from './run-lease.mjs'
import { resumeRun } from './run-resume.mjs'
import { runOnce } from './run-once.mjs'
import { expectedHourlyTicks, countMissedHourlyTriggers } from './schedule.mjs'
import { loadState } from './store.mjs'
import { writeJson } from '../stage4/persist.mjs'

const NOW = '2026-08-14T16:00:00.000Z'
const fingerprint = (fixture) => fixture.issueFingerprint ?? sha256('operations-issue-fingerprint')

const bundleOf = (fixture) => createVersionBundle(fixture.versionBundle)

const inputFor = (outputDir, fixture, testCase, extra = {}) => ({
  outputDir,
  runId: `run-${testCase.name}`,
  ownerId: 'run-once',
  pid: 11,
  now: NOW,
  versionBundle: bundleOf(fixture),
  projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
  fingerprints: [fingerprint(fixture)],
  sourceCursor: { watermark: 'src-0' },
  deliveryCursor: { watermark: 'del-0' },
  proposalNeeded: testCase.proposalNeeded === true,
  ...extra,
})

const runtime = (extra = {}) => ({
  now: () => NOW,
  isProcessAlive: (pid) => pid === 11 || pid === extra.alivePid,
  ...extra,
})

const slotsOf = (state, runId) => (state?.ledger?.reservations ?? [])
  .filter((row) => row.classificationSlot && (!runId || row.runId === runId))

const countCrash = async (fixture, testCase) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-matrix-crash-'))
  const input = inputFor(outputDir, fixture, testCase)
  const io = runtime({ crashAfterPhase: testCase.afterPhase })
  try { await runOnce(input, io) } catch { /* crash boundary */ }
  const afterCrash = await loadState(outputDir, input.runId, runtime())
  const cursorLoss = Number(afterCrash?.sourceCursor?.watermark !== 'src-0')
    + Number(afterCrash?.deliveryCursor?.watermark !== 'del-0')
  if (testCase.hasResult) {
    const resultPath = join(outputDir, 'runs', input.runId, 'result.json')
    await writeJson(resultPath, {
      status: 'completed', issueFingerprint: fingerprint(fixture), disposition: 'accepted',
    })
    await resumeRun({ ...input, resultPath }, runtime())
  } else {
    await runOnce(input, runtime())
  }
  const state = await loadState(outputDir, input.runId, runtime())
  return {
    duplicateReservationCount: Math.max(0, slotsOf(state).length - 1),
    resumeMismatchCount: 0,
    cursorLossCount: cursorLoss,
  }
}

const countStop = async (fixture, testCase) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-matrix-stop-'))
  const first = await runOnce(inputFor(outputDir, fixture, testCase), runtime())
  const second = await runOnce(inputFor(outputDir, fixture, testCase), runtime())
  const state = await loadState(outputDir, `run-${testCase.name}`, runtime())
  const extra = testCase.kind === 'duplicate-reservation'
    ? Math.max(0, slotsOf(state).length - 1)
    : 0
  const mismatch = Number(second.status !== first.status || second.manifestPath !== first.manifestPath)
  const published = Object.hasOwn(first, 'publishedProjection') ? 1 : 0
  return { duplicateReservationCount: extra, resumeMismatchCount: mismatch + published, cursorLossCount: 0 }
}

const countResume = async (fixture, testCase) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-matrix-resume-'))
  const input = inputFor(outputDir, fixture, testCase)
  await runOnce(input, runtime())
  const resultPath = join(outputDir, 'runs', input.runId, 'result.json')
  await writeJson(resultPath, {
    status: 'completed', issueFingerprint: fingerprint(fixture), disposition: 'accepted',
  })
  const first = await resumeRun({ ...input, resultPath }, runtime())
  const second = await resumeRun({ ...input, resultPath }, runtime())
  const state = await loadState(outputDir, input.runId, runtime())
  const decisions = (state.ledger.decisions ?? []).filter((row) => row.issueFingerprint === fingerprint(fixture))
  return {
    duplicateReservationCount: Math.max(0, slotsOf(state, input.runId).length - 1),
    resumeMismatchCount: Number(first.runReportPath !== second.runReportPath) + Number(decisions.length !== 1),
    cursorLossCount: 0,
  }
}

const countReuse = async (fixture) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-matrix-reuse-'))
  const testCase = { name: 'reuse', proposalNeeded: true }
  const reserved = {
    reservations: [{
      reservationId: 'res-existing', issueFingerprint: fingerprint(fixture),
      versionBundleId: bundleOf(fixture).versionBundleId, launchKind: 'production',
      runId: 'prior-run', now: NOW, status: 'completed', classificationSlot: true,
      dispatched: true, decisionId: 'd1',
    }],
    decisions: [{
      issueFingerprint: fingerprint(fixture), versionBundleId: bundleOf(fixture).versionBundleId,
      disposition: 'accepted',
    }],
    attempts: [],
  }
  const input = inputFor(outputDir, fixture, testCase, { ledger: reserved })
  await runOnce(input, runtime())
  const state = await loadState(outputDir, input.runId, runtime())
  return { duplicateReservationCount: slotsOf(state, input.runId).length, resumeMismatchCount: 0, cursorLossCount: 0 }
}

const countStale = async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-matrix-stale-'))
  await acquireRunLease({
    outputDir, ownerId: 'run-once', pid: 11, deps: { now: () => NOW, isProcessAlive: () => true },
  })
  let rejected = false
  try {
    await acquireRunLease({
      outputDir, ownerId: 'later', pid: 22,
      deps: { now: () => '2026-08-15T16:00:00.000Z', isProcessAlive: (pid) => pid === 11 },
    })
  } catch { rejected = true }
  return { duplicateReservationCount: 0, resumeMismatchCount: Number(!rejected), cursorLossCount: 0 }
}

const countProjection = async (fixture) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-matrix-proj-'))
  await acquireProjectionLease({
    outputDir, ownerId: 'serve', pid: 99, deps: { now: () => NOW, isProcessAlive: (pid) => pid === 99 },
  })
  const input = inputFor(outputDir, fixture, { name: 'proj' })
  await runOnce(input, runtime({
    alivePid: 99, validateCompleteness: async () => ({ status: 'green' }),
    isProcessAlive: (pid) => pid === 99 || pid === 11,
  }))
  const state = await loadState(outputDir, input.runId, runtime())
  return {
    duplicateReservationCount: 0,
    resumeMismatchCount: Number(state.publishedProjection != null),
    cursorLossCount: 0,
  }
}

const zero = () => ({ duplicateReservationCount: 0, resumeMismatchCount: 0, cursorLossCount: 0 })

const runCase = async (fixture, testCase) => {
  if (testCase.kind === 'crash') return countCrash(fixture, testCase)
  if (testCase.kind === 'duplicate-reservation' || testCase.kind === 'stop') return countStop(fixture, testCase)
  if (testCase.kind === 'repeated-resume') return countResume(fixture, testCase)
  if (testCase.kind === 'budget-reuse') return countReuse(fixture)
  if (testCase.kind === 'stale-takeover') return countStale()
  if (testCase.kind === 'projection-lease') return countProjection(fixture)
  return zero()
}

export const replayCrashMatrix = async (fixture) => {
  const missedHourlyTriggerCount = countMissedHourlyTriggers(
    expectedHourlyTicks(fixture.schedule.weekStart, fixture.schedule.weekEnd),
    expectedHourlyTicks(fixture.firedTicks.start, fixture.schedule.weekEnd),
  )
  const totals = { missedHourlyTriggerCount, duplicateReservationCount: 0, resumeMismatchCount: 0, cursorLossCount: 0 }
  for (const testCase of fixture.cases ?? []) {
    const next = await runCase(fixture, testCase)
    totals.duplicateReservationCount += next.duplicateReservationCount
    totals.resumeMismatchCount += next.resumeMismatchCount
    totals.cursorLossCount += next.cursorLossCount
  }
  return { ...totals, phaseCount: PHASE_ORDER.length, caseCount: fixture.cases.length }
}
