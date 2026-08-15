import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { acquireProjectionLease } from '../../lib/journal/lease.mjs'
import { PHASE_ORDER } from '../../lib/operations/phase-manifest.mjs'
import { readRunLease } from '../../lib/operations/run-lease.mjs'
import { resumeRun } from '../../lib/operations/run-resume.mjs'
import { runOnce } from '../../lib/operations/run-once.mjs'
import { reserveProposalBudget } from '../../lib/proposal/budget.mjs'
import {
  baseInput, createBundle, fakeRuntime, FINGERPRINT, fsDeps, NOW, reportPath, spawnPath, tempOutput,
} from './fixtures.mjs'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

describe('runOnce', () => {
  it('stops durably when model work is required', async () => {
    const outputDir = await tempOutput('stop')
    const input = baseInput(outputDir, { proposalNeeded: true })
    const result = await runOnce(input, fakeRuntime())
    expect(result).toEqual({
      status: 'awaiting_outer_orchestrator', manifestPath: spawnPath(outputDir, input.runId),
    })
    expect(result).not.toHaveProperty('publishedProjection')
    const manifest = await readJson(result.manifestPath)
    expect(manifest.status).toBe('awaiting_outer_orchestrator')
  })

  it('reconciles a prior incomplete stop instead of emitting a second reservation', async () => {
    const outputDir = await tempOutput('prior')
    const input = baseInput(outputDir, { proposalNeeded: true })
    const first = await runOnce(input, fakeRuntime())
    const second = await runOnce(input, fakeRuntime())
    const state = await readJson(join(outputDir, 'runs', input.runId, 'state.json'))
    const slots = (state.ledger?.reservations ?? []).filter((row) => row.classificationSlot)
    expect(second).toEqual(first)
    expect(slots).toHaveLength(1)
  })

  it('does not consume a new classification slot for a reused fingerprint and bundle', async () => {
    const outputDir = await tempOutput('reuse')
    const bundle = createBundle()
    const reserved = reserveProposalBudget({
      request: {
        launchKind: 'production', now: NOW, issueFingerprint: FINGERPRINT,
        versionBundle: bundle, runId: 'prior-run', reservationId: 'res-existing',
        estimatedPromptTokens: 10, estimatedResponseTokens: 5,
      },
      ledger: { reservations: [], decisions: [], attempts: [] },
    })
    const input = baseInput(outputDir, {
      proposalNeeded: true, versionBundle: bundle,
      ledger: {
        reservations: [reserved.reservation],
        decisions: [{
          issueFingerprint: FINGERPRINT, versionBundleId: bundle.versionBundleId,
          disposition: 'accepted',
        }],
        attempts: [],
      },
    })
    await runOnce(input, fakeRuntime())
    const state = await readJson(join(outputDir, 'runs', input.runId, 'state.json'))
    const newSlots = (state.ledger.reservations ?? [])
      .filter((row) => row.classificationSlot && row.runId === input.runId)
    expect(newSlots).toHaveLength(0)
  })

  it('leaves the run not_yet_evaluated and unpublished when completeness is absent', async () => {
    const outputDir = await tempOutput('uneval')
    const input = baseInput(outputDir)
    const result = await runOnce(input, fakeRuntime())
    const report = await readJson(result.runReportPath)
    expect(result).toEqual({ status: 'complete', runReportPath: reportPath(outputDir, input.runId) })
    expect(report.completeness).toBe('not_yet_evaluated')
    expect(report.publishedProjection).toBeUndefined()
    expect(report.notified).toBe(false)
    expect((await readRunLease(outputDir, fsDeps())).released).toBe(true)
  })

  it('does not let an undefined runtime.now overwrite the input clock', async () => {
    const outputDir = await tempOutput('clock')
    const input = baseInput(outputDir)
    const result = await runOnce(input, fakeRuntime({ now: undefined }))
    expect(result).toEqual({ status: 'complete', runReportPath: reportPath(outputDir, input.runId) })
    expect((await readRunLease(outputDir, fsDeps())).acquiredAt).toBe(NOW)
  })

  it('resumes after a crash at every phase boundary without losing cursors', async () => {
    const outputDir = await tempOutput('crash')
    const input = baseInput(outputDir, { proposalNeeded: true })
    await expect(runOnce(input, fakeRuntime({ crashAfterPhase: PHASE_ORDER[0] })))
      .rejects.toThrow(/crash/i)
    const resumed = await runOnce(input, fakeRuntime())
    expect(resumed.status).toBe('awaiting_outer_orchestrator')
    const state = await readJson(join(outputDir, 'runs', input.runId, 'state.json'))
    expect(state.sourceCursor.watermark).toBe('src-0')
    expect(state.deliveryCursor.watermark).toBe('del-0')
  })

  it('resumes a stored complete that has no report and still holds the lease', async () => {
    const outputDir = await tempOutput('last-crash')
    const input = baseInput(outputDir)
    const lastPhase = PHASE_ORDER[PHASE_ORDER.length - 1]
    await expect(runOnce(input, fakeRuntime({ crashAfterPhase: lastPhase })))
      .rejects.toThrow(/crash/i)
    const crashed = await readJson(join(outputDir, 'runs', input.runId, 'state.json'))
    const held = await readRunLease(outputDir, fsDeps())
    expect(crashed.status).toBe('complete')
    expect(crashed.runReportPath).toBeNull()
    expect(held.released).toBe(false)
    expect(held.ownerId).toBe('run-once')
    expect(held.pid).toBe(11)
    const result = await runOnce(input, fakeRuntime())
    expect(result).toEqual({ status: 'complete', runReportPath: reportPath(outputDir, input.runId) })
    expect((await readRunLease(outputDir, fsDeps())).released).toBe(true)
  })

  it('does not steal a projection lease held by a live owner', async () => {
    const outputDir = await tempOutput('proj')
    await acquireProjectionLease({
      outputDir, ownerId: 'serve', pid: 99, deps: fsDeps({ isProcessAlive: (pid) => pid === 99 }),
    })
    const input = baseInput(outputDir)
    const result = await runOnce(input, fakeRuntime({
      validateCompleteness: async () => ({ status: 'green' }),
      isProcessAlive: (pid) => pid === 99 || pid === 11,
    }))
    const report = await readJson(result.runReportPath)
    expect(report.publishedProjection).toBeUndefined()
    expect(report.projectionLeaseHeldByLiveOwner).toBe(true)
  })
})

describe('resumeRun', () => {
  it('does not let an undefined runtime.now overwrite the input clock', async () => {
    const outputDir = await tempOutput('resume-now')
    const input = baseInput(outputDir, { proposalNeeded: true })
    const stopped = await runOnce(input, fakeRuntime())
    const resultPath = join(outputDir, 'runs', input.runId, 'result.json')
    await fakeRuntime().writeJson(resultPath, {
      status: 'completed', issueFingerprint: FINGERPRINT, disposition: 'accepted',
    })
    const result = await resumeRun(
      { ...input, resultPath },
      fakeRuntime({ now: undefined }),
    )
    expect(result).toEqual({ status: 'complete', runReportPath: reportPath(outputDir, input.runId) })
  })

  it('validates result evidence and is idempotent for the same boundary', async () => {
    const outputDir = await tempOutput('resume')
    const input = baseInput(outputDir, { proposalNeeded: true })
    const stopped = await runOnce(input, fakeRuntime())
    const resultPath = join(outputDir, 'runs', input.runId, 'result.json')
    await fakeRuntime().writeJson(resultPath, {
      status: 'completed', issueFingerprint: FINGERPRINT, disposition: 'accepted',
    })
    const first = await resumeRun({ ...input, resultPath }, fakeRuntime())
    const second = await resumeRun({ ...input, resultPath }, fakeRuntime())
    const state = await readJson(join(outputDir, 'runs', input.runId, 'state.json'))
    const decisions = (state.ledger?.decisions ?? [])
      .filter((row) => row.issueFingerprint === FINGERPRINT)
    expect(first).toEqual({ status: 'complete', runReportPath: reportPath(outputDir, input.runId) })
    expect(second).toEqual(first)
    expect(decisions).toHaveLength(1)
    expect(stopped.manifestPath).toBe(spawnPath(outputDir, input.runId))
  })
})
