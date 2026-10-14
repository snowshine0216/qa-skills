import { mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { appendControllerEvent, readControllerEvents } from '../../lib/execution-control/controllerRepository.mjs'
import { blockerId } from '../../lib/execution-control/scopedAdmission.mjs'
const entry = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
export const cli = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', timeout: 15000 })
export async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-retirement-'))
  const scope = { environment_build: 'e', surface: 'library', fixture_id: 'F' }
  const id = blockerId({ runId: 'r', scope, prerequisiteId: 'C', resetEpoch: 'epoch-1' })
  const evidence = join(runDir, 'repair.json')
  await writeFile(evidence, '{}\n')
  await writeFile(join(runDir, 'run.json'), '{"run_id":"r"}')
  await appendControllerEvent(runDir, { run_id: 'r', unit_id: 'A', observation_kind: 'prerequisite_failure',
    evidence_refs: ['repair.json'], blocker_candidate: { prerequisite_id: 'C', scope, reset_epoch: 'epoch-1' } })
  const request = () => cli('record-blocker-resolution', runDir, '--blocker-id', id, '--evidence-file', evidence)
  return { runDir, id, evidence, request }
}
export const attemptPath = (runDir, aux) => join(runDir, 'auxiliary', aux.aux_id, 'attempts', String(aux.generation), 'attempt.json')
export const retirementPath = (runDir, aux) => join(runDir, 'auxiliary', aux.aux_id, 'attempts', String(aux.generation), 'reservation_retirement.json')
export const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
export const events = readControllerEvents
export const mark = (runDir, aux) => cli('mark-auxiliary-dispatched', runDir, '--aux-id', aux.aux_id,
  '--attempt', String(aux.generation), '--subagent', 'qa-scenario-executor', '--manifest-path', aux.manifest_path)
export async function writeMeasuredResult(runDir, aux) {
  const { mkdir } = await import('node:fs/promises')
  const ref = `auxiliary/${aux.aux_id}/attempts/${aux.generation}/evidence/probe.json`
  await mkdir(join(runDir, ref, '..'), { recursive: true })
  await writeFile(join(runDir, ref), '{}')
  const stamp = Date.now()
  await writeFile(aux.output_path, JSON.stringify({ schema_version: 'qbt-auxiliary-result/v1', run_id: 'r',
    aux_id: aux.aux_id, generation: aux.generation, proposal_digest: aux.proposal_digest,
    source_fingerprint: aux.source_fingerprint, scope: aux.scope, reset_epoch: 'epoch-1', outcome: 'passed',
    oracle: { kind: 'prerequisite_ready', expected: true }, observations: [], evidence_refs: [ref],
    started_at: new Date(stamp - 1000).toISOString(), finished_at: new Date(stamp).toISOString(),
    active_seconds: 1, usage: null, usage_provenance: 'unavailable' }))
}
export const commit = (runDir, aux) => cli('commit-auxiliary', runDir, '--aux-id', aux.aux_id,
  '--attempt', String(aux.generation), '--result-file', aux.output_path)
