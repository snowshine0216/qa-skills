import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { auxiliaryProposalDigest } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'

const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const cli = (args) => spawnSync(process.execPath, [ENTRY, ...args], {
  encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})
const json = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)

async function fixture() {
  const runDir = await mkdtemp(join(await realpath(tmpdir()), 'aux-behavioral-'))
  await json(join(runDir, 'run.json'), { run_id: 'run-aux' })
  const scope = {
    environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'],
  }
  const envelope = {
    schema_version: 'qbt-auxiliary/v1', run_id: 'run-aux', subtype: 'diagnosis', scope,
    reset_epoch: 'epoch-1', parent_planned_ids: ['S-1'],
    body: { oracle: { kind: 'behavior', expected: 'selector remains targeted' } },
    budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {},
  }
  const input = join(runDir, 'auxiliary-input.json')
  await json(input, { ...envelope, proposal_digest: auxiliaryProposalDigest(envelope) })
  const preparedCall = cli(['prepare-auxiliary', runDir, '--auxiliary-file', input])
  expect(preparedCall.status).toBe(0)
  const prepared = JSON.parse(preparedCall.stdout)
  const marked = cli(['mark-auxiliary-dispatched', runDir, '--aux-id', prepared.aux_id,
    '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', prepared.manifest_path])
  expect(marked.status).toBe(0)
  const evidenceRef = `auxiliary/${prepared.aux_id}/attempts/1/evidence/behavior.json`
  await mkdir(join(runDir, 'auxiliary', prepared.aux_id, 'attempts', '1', 'evidence'), { recursive: true })
  await json(join(runDir, evidenceRef), { observed: 'untargeted' })
  return { runDir, prepared, evidenceRef, scope }
}

function resultFor({ prepared, evidenceRef, scope }, confirmation = 'candidate') {
  const finished = Date.now()
  return {
    schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-aux', aux_id: prepared.aux_id,
    generation: 1, proposal_digest: prepared.proposal_digest,
    source_fingerprint: prepared.source_fingerprint, scope, reset_epoch: 'epoch-1',
    outcome: 'failed', oracle: { kind: 'behavior', expected: 'selector remains targeted' },
    observations: ['selector became untargeted'], evidence_refs: [evidenceRef],
    started_at: new Date(finished - 1000).toISOString(), finished_at: new Date(finished).toISOString(),
    active_seconds: 1, usage: null, usage_provenance: 'unavailable',
    behavioral_candidates: [{
      schema_version: 'qbt-behavioral-candidate/v1', source: 'exploration',
      oracle: { description: 'Selector remains targeted', source_ref: 'charter.md#oracle' },
      expected_behavior: 'Selector remains targeted', observed_behavior: 'Selector became untargeted',
      reproduction_steps: ['Open dashboard', 'Move selector'], evidence_refs: [evidenceRef],
      execution: { run_id: 'run-aux', unit_kind: 'auxiliary', unit_id: prepared.aux_id,
        generation: 1, source_fingerprint: prepared.source_fingerprint },
      scope, confirmation,
    }],
  }
}

const commit = ({ runDir, prepared }) => cli(['commit-auxiliary', runDir,
  '--aux-id', prepared.aux_id, '--attempt', '1', '--result-file', prepared.output_path])

describe('auxiliary behavioral candidate commit', () => {
  it('retains a validated candidate and rejects executor confirmation before canonical publication', async () => {
    const valid = await fixture()
    await json(valid.prepared.output_path, resultFor(valid))
    expect(commit(valid).status).toBe(0)
    const canonical = JSON.parse(await readFile(join(valid.runDir, 'auxiliary',
      valid.prepared.aux_id, 'result.json'), 'utf8'))
    expect(canonical.behavioral_candidates[0].execution).toMatchObject({
      generation: 1, source_fingerprint: valid.prepared.source_fingerprint,
    })
    const receipt = JSON.parse(await readFile(join(valid.runDir, 'auxiliary',
      valid.prepared.aux_id, 'attempts', '1', 'terminal_actor_receipt.json'), 'utf8'))
    expect(receipt.canonical_result_sha256).toBe(canonicalResultSha256(canonical))
    const legacyBehavioralReceipt = { ...receipt }
    delete legacyBehavioralReceipt.canonical_result_sha256
    await json(join(valid.runDir, 'auxiliary', valid.prepared.aux_id, 'attempts', '1',
      'terminal_actor_receipt.json'), legacyBehavioralReceipt)
    const unboundReplay = commit(valid)
    expect(unboundReplay.status).toBe(1)
    expect(unboundReplay.stderr).toContain('AUXILIARY_TERMINAL_RECEIPT_MISMATCH')

    const forged = await fixture()
    await json(forged.prepared.output_path, resultFor(forged, 'confirmed'))
    const rejected = commit(forged)
    expect(rejected.status).toBe(1)
    expect(rejected.stderr).toContain('BEHAVIORAL_CANDIDATE_INVALID')
    expect(existsSync(join(forged.runDir, 'auxiliary', forged.prepared.aux_id, 'result.json'))).toBe(false)
  }, NODE_TIMEOUT_MS * 8)
})
