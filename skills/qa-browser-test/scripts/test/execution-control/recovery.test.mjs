import { describe, expect, it } from 'vitest'
import { releaseDerivedHolds } from '../../lib/execution-control/recovery.mjs'
import { resolveV3PauseCauses } from '../../lib/execution-control/v3Recovery.mjs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { appendControllerEvent, readControllerEvents } from '../../lib/execution-control/controllerRepository.mjs'
import { blockerId } from '../../lib/execution-control/scopedAdmission.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { withCommitLock } from '../../lib/unit-commit/commitLock.mjs'
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + 5000
const TWELVE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 12 + 5000
const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const cli = (...args) => spawnSync(process.execPath, [ENTRY, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
const cliAsync = (args) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [ENTRY, ...args], { timeout: NODE_TIMEOUT_MS })
  let stdout = '', stderr = ''
  child.stdout.on('data', (data) => { stdout += data }); child.stderr.on('data', (data) => { stderr += data })
  child.on('close', (status) => resolve({ status, stdout, stderr })); child.on('error', reject)
})
const requestResolution = (runDir, id, evidence) => JSON.parse(cli('record-blocker-resolution', runDir, '--blocker-id', id, '--evidence-file', evidence).stdout)
const commitAux = (runDir, prepared) => cli('commit-auxiliary', runDir, '--aux-id', prepared.aux_id,
  '--attempt', String(prepared.generation), '--result-file', prepared.output_path)
async function passReprobe(runDir, prepared, { booked = false } = {}) {
  if (!booked) expect(cli('mark-auxiliary-dispatched', runDir, '--aux-id', prepared.aux_id,
    '--attempt', String(prepared.generation), '--subagent', 'qa-scenario-executor',
    '--manifest-path', prepared.manifest_path).status).toBe(0)
  const evidenceRef = `auxiliary/${prepared.aux_id}/attempts/${prepared.generation}/evidence/probe.json`
  await mkdir(join(runDir, evidenceRef, '..'), { recursive: true })
  await writeFile(join(runDir, evidenceRef), '{}\n')
  const stamp = Date.now()
  await writeFile(prepared.output_path, `${JSON.stringify({
    schema_version: 'qbt-auxiliary-result/v1', run_id: 'r', aux_id: prepared.aux_id,
    generation: prepared.generation, proposal_digest: prepared.proposal_digest,
    source_fingerprint: prepared.source_fingerprint, scope: prepared.scope, reset_epoch: 'epoch-1',
    outcome: 'passed', oracle: { kind: 'prerequisite_ready', expected: true }, observations: [],
    evidence_refs: [evidenceRef], started_at: new Date(stamp - 1000).toISOString(),
    finished_at: new Date(stamp).toISOString(), active_seconds: 1, usage: null, usage_provenance: 'unavailable',
  })}\n`)
}
describe('selective recovery', () => {
  it('releases only repaired v3 causes and preserves attempted failures', () => {
    const causes = [{ blocker_id: 'b1', state: 'confirmed' }, { blocker_id: 'b2', state: 'confirmed' }]
    expect(resolveV3PauseCauses(causes, { blocker_id: 'b1', successful: true }).unresolved)
      .toEqual([{ blocker_id: 'b2', state: 'confirmed' }])
    const units = [{ id: 'pending', attempt_count: 0, held_by: ['b1'] },
      { id: 'failed', attempt_count: 1, status: 'fail', held_by: ['b1'] }]
    const released = releaseDerivedHolds(units, { blockerId: 'b1', remainingBlockerIds: [] })
    expect(released.pending).toEqual(['pending'])
    expect(released.preserved).toEqual(['failed'])
  })
  it('requires a current request with the source blocker coordinates', { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-current-recovery-'))
    const scope = { environment_build: 'e', surface: 'library', fixture_id: 'F' }
    const id = blockerId({ runId: 'r', scope, prerequisiteId: 'C', resetEpoch: 'epoch-1' })
    await appendControllerEvent(runDir, { run_id: 'r', unit_id: 'A',
      observation_kind: 'prerequisite_failure', evidence_refs: ['repair.json'],
      blocker_candidate: { prerequisite_id: 'C', scope, reset_epoch: 'epoch-1' } })
    await appendControllerEvent(runDir, { type: 'blocker_resolved', blocker_id: id,
      scope, reset_epoch: 'epoch-1', successful: true })
    expect(cli('resume-affected', runDir, '--blocker-id', id).stderr)
      .toContain('BLOCKER_REPROBE_REQUIRED')

    const foreignScope = { ...scope, fixture_id: 'G' }
    await appendControllerEvent(runDir, { type: 'blocker_resolution_requested', blocker_id: id,
      request_id: 'foreign', scope: foreignScope, reset_epoch: 'epoch-1' })
    await appendControllerEvent(runDir, { type: 'blocker_resolved', blocker_id: id,
      request_id: 'foreign', scope: foreignScope, reset_epoch: 'epoch-1', successful: true })
    expect(cli('resume-affected', runDir, '--blocker-id', id).stderr)
      .toContain('BLOCKER_REPROBE_REQUIRED')
  })
  it('binds recovery and resume to the latest public CLI request', { timeout: TWELVE_SPAWN_BUDGET_MS }, async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-recovery-'))
    const evidence = join(runDir, 'repair.json')
    await writeFile(evidence, '{}\n')
    const scope = { environment_build: 'e', surface: 'library', fixture_id: 'F' }
    const id = blockerId({ runId: 'r', scope, prerequisiteId: 'C', resetEpoch: 'epoch-1' })
    await appendControllerEvent(runDir, { run_id: 'r', unit_id: 'A', observation_kind: 'prerequisite_failure',
      evidence_refs: ['repair.json'], blocker_candidate: { prerequisite_id: 'C', scope, reset_epoch: 'epoch-1' } })
    const concurrentArgs = ['record-blocker-resolution', runDir,
      '--blocker-id', id, '--evidence-file', evidence]
    const pending = await withCommitLock(runDir, async () => {
      const launched = [cliAsync(concurrentArgs), cliAsync(concurrentArgs)]
      await new Promise((resolve) => setTimeout(resolve, 750))
      return launched
    })
    const concurrent = (await Promise.all(pending)).map((result) => JSON.parse(result.stdout))
    expect(new Set(concurrent.map((result) => result.request_id)).size).toBe(2)
    expect(new Set(concurrent.map((result) => result.auxiliary.aux_id)).size).toBe(2)
    const first = requestResolution(runDir, id, evidence)
    expect(first.request_id).toMatch(/^resolution-[a-f0-9]{64}$/)
    const firstManifest = JSON.parse(await readFile(join(runDir, 'auxiliary',
      first.auxiliary.aux_id, 'manifest.json'), 'utf8'))
    expect(firstManifest.body).toMatchObject({ blocker_id: id, request_id: first.request_id })
    await passReprobe(runDir, first.auxiliary)
    expect(cli('resume-affected', runDir, '--blocker-id', id).stderr).toContain('BLOCKER_REPROBE_REQUIRED')
    expect(commitAux(runDir, first.auxiliary).status).toBe(0)
    const second = requestResolution(runDir, id, evidence)
    expect(second.request_id).not.toBe(first.request_id)
    await passReprobe(runDir, second.auxiliary)
    expect(cli('resume-affected', runDir, '--blocker-id', id).stderr).toContain('BLOCKER_REPROBE_REQUIRED')
    expect(commitAux(runDir, second.auxiliary).status).toBe(0)
    const exhausted = cli('record-blocker-resolution', runDir,
      '--blocker-id', id, '--evidence-file', evidence)
    expect(exhausted.stderr).toContain('AUXILIARY_BUDGET_EXHAUSTED')
    const latestRequest = (await readControllerEvents(runDir)).filter((event) => event.type === 'blocker_resolution_requested').at(-1)
    expect(latestRequest.request_id).toBe(second.request_id)
    expect(latestRequest.request_id).toBe(second.request_id)
    expect(JSON.parse(cli('resume-affected', runDir, '--blocker-id', id).stdout).status).toBe('released')
  })
  it('settles superseded reprobes and replays exact missing resolution publication', { timeout: TWELVE_SPAWN_BUDGET_MS }, async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-reprobe-binding-'))
    const evidence = join(runDir, 'repair.json')
    await writeFile(evidence, '{}\n')
    const scope = { environment_build: 'e', surface: 'library', fixture_id: 'F' }
    const scopeB = { ...scope, fixture_id: 'G' }
    const candidate = (prerequisiteId) => ({ prerequisite_id: prerequisiteId, scope: prerequisiteId === 'B' ? scopeB : scope,
      reset_epoch: 'epoch-1' })
    const idA = blockerId({ runId: 'r', scope, prerequisiteId: 'A', resetEpoch: 'epoch-1' })
    const idB = blockerId({ runId: 'r', scope: scopeB, prerequisiteId: 'B', resetEpoch: 'epoch-1' })
    await appendControllerEvent(runDir, { run_id: 'r', unit_id: 'source-A',
      observation_kind: 'prerequisite_failure', evidence_refs: ['repair.json'],
      blocker_candidate: candidate('A') })
    await appendControllerEvent(runDir, { run_id: 'r', unit_id: 'source-B',
      observation_kind: 'prerequisite_failure', evidence_refs: ['repair.json'],
      blocker_candidate: candidate('B') })
    const request = (id) => requestResolution(runDir, id, evidence)
    const oldA = request(idA)
    await passReprobe(runDir, oldA.auxiliary)
    const currentA = request(idA)
    expect(currentA.auxiliary.status).toBe('awaiting_settlement')
    const currentB = request(idB)
    expect(commitAux(runDir, oldA.auxiliary).status).toBe(0)
    let events = await readControllerEvents(runDir)
    const oldReceipt = JSON.parse(await readFile(join(runDir, 'auxiliary',
      oldA.auxiliary.aux_id, 'attempts', String(oldA.auxiliary.generation),
      'terminal_actor_receipt.json'), 'utf8'))
    expect(oldReceipt).toMatchObject({ aux_id: oldA.auxiliary.aux_id,
      generation: oldA.auxiliary.generation, outcome: 'passed' })
    expect(oldReceipt.dispatch_identity).toBeTruthy()
    expect(events).toContainEqual(expect.objectContaining({ type: 'reprobe_superseded',
      blocker_id: idA, request_id: oldA.request_id, credit: false }))
    expect(events.some((event) => event.type === 'blocker_resolved')).toBe(false)
    await writeFile(join(runDir, 'control', 'events.jsonl'), events
      .filter((event) => event.type !== 'reprobe_superseded')
      .map((event) => `${JSON.stringify(event)}\n`).join(''))
    const supersededReplay = commitAux(runDir, oldA.auxiliary)
    expect(JSON.parse(supersededReplay.stdout).status).toBe('already_committed')
    events = await readControllerEvents(runDir)
    expect(events).toContainEqual(expect.objectContaining({ type: 'reprobe_superseded',
      blocker_id: idA, request_id: oldA.request_id, credit: false }))
    const currentInput = join(runDir, 'current-auxiliary.json')
    await writeFile(currentInput, JSON.stringify(currentA.auxiliary.auxiliary_work))
    const currentPrepared = JSON.parse(cli('prepare-auxiliary', runDir, '--auxiliary-file', currentInput).stdout)
    await passReprobe(runDir, currentPrepared)
    expect(commitAux(runDir, currentPrepared).status).toBe(0)
    events = await readControllerEvents(runDir)
    expect(events.filter((event) => event.type === 'blocker_resolved')).toEqual([
      expect.objectContaining({ blocker_id: idA, request_id: currentA.request_id }),
    ])
    expect(events.some((event) => event.type === 'blocker_resolved'
      && event.request_id === currentB.request_id)).toBe(false)
    await writeFile(join(runDir, 'control', 'events.jsonl'), events
      .filter((event) => event.type !== 'blocker_resolved')
      .map((event) => `${JSON.stringify(event)}\n`).join(''))
    const replay = commitAux(runDir, currentPrepared)
    expect(JSON.parse(replay.stdout).status).toBe('already_committed')
    events = await readControllerEvents(runDir)
    expect(events).toContainEqual(expect.objectContaining({ type: 'blocker_resolved',
      blocker_id: idA, request_id: currentA.request_id }))
    expect(cli('resume-affected', runDir, '--blocker-id', idB).stderr)
      .toContain('BLOCKER_REPROBE_REQUIRED')
    expect(JSON.parse(cli('resume-affected', runDir, '--blocker-id', idA).stdout).status)
      .toBe('released')
  })
  it('persists v3 resolved-cause history and requeues only eligible derived pending units', { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-v3-recovery-'))
    const scope = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
    const resolvedId = blockerId({ runId: 'r', scope, prerequisiteId: 'C', resetEpoch: 'epoch-1' })
    const otherId = blockerId({ runId: 'r', scope: { ...scope, fixture_id: 'G' },
      prerequisiteId: 'D', resetEpoch: 'epoch-1' })
    await appendControllerEvent(runDir, { run_id: 'r', unit_id: 'source',
      observation_kind: 'prerequisite_failure', evidence_refs: ['repair.json'],
      blocker_candidate: { prerequisite_id: 'C', scope, reset_epoch: 'epoch-1' } })
    await appendControllerEvent(runDir, { type: 'blocker_resolution_requested', blocker_id: resolvedId,
      request_id: 'request-resolved', scope, reset_epoch: 'epoch-1' })
    await appendControllerEvent(runDir, { type: 'blocker_resolved', blocker_id: resolvedId,
      request_id: 'request-resolved', scope, reset_epoch: 'epoch-1', successful: true,
      aux_id: 'aux-reprobe', generation: 2 })
    await writeFile(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({
      events: [
        { unit_id: 'eligible', status: 'blocked', reason: 'fixture', attempt: 0,
          evidence: { derived_from: 'source', blocker_id: resolvedId } },
        { unit_id: 'attempted', status: 'fail', reason: 'fixture', attempt: 1,
          evidence: { mismatch: true, blocker_id: resolvedId } },
        { unit_id: 'other-held', status: 'blocked', reason: 'fixture', attempt: 0,
          evidence: { derived_from: 'other', blocker_id: otherId } },
      ],
      paused: true,
      pause_causes: [
        { blocker_id: resolvedId, source_unit_id: 'source', state: 'confirmed',
          derived_hold_ids: ['eligible', 'attempted'] },
        { blocker_id: otherId, source_unit_id: 'other', state: 'confirmed',
          derived_hold_ids: ['other-held'] },
      ],
    }))
    const released = cli('resume-affected', runDir, '--blocker-id', resolvedId)
    expect(released.status, released.stderr).toBe(0)
    const journal = JSON.parse(await import('node:fs/promises').then(({ readFile }) => (
      readFile(join(runDir, 'coverage_v3_unit_journal.json'), 'utf8'))))
    expect(journal.paused).toBe(true)
    expect(journal.pause_causes.map((cause) => cause.blocker_id)).toEqual([otherId])
    expect(journal.pause_cause_history).toContainEqual(expect.objectContaining({
      type: 'pause_cause_resolved', blocker_id: resolvedId, aux_id: 'aux-reprobe', generation: 2,
    }))
    expect(journal.events.filter((event) => event.unit_id === 'eligible').at(-1))
      .toMatchObject({ status: 'pending', attempt: 0, reason: 'pause_cause_resolved' })
    expect(journal.events.filter((event) => event.unit_id === 'attempted').at(-1).status).toBe('fail')
    expect(journal.events.filter((event) => event.unit_id === 'other-held').at(-1).status).toBe('blocked')
    expect(cli('resume-affected', runDir, '--blocker-id', resolvedId).status).toBe(0)
    const replayed = JSON.parse(await import('node:fs/promises').then(({ readFile }) => (
      readFile(join(runDir, 'coverage_v3_unit_journal.json'), 'utf8'))))
    expect(replayed.events.filter((event) => event.unit_id === 'eligible'
      && event.reason === 'pause_cause_resolved')).toHaveLength(1)
    expect(replayed.pause_cause_history.filter((event) => event.blocker_id === resolvedId)).toHaveLength(1)
  })
})
