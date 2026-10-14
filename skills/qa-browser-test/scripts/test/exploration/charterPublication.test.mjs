import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy, readCommittedExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { advanceExecutionControl } from '../../lib/dispatch-control/executionControlAdvance.mjs'
import { appendControllerEvent, readControllerEvents } from '../../lib/execution-control/controllerRepository.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'
import { markAuxiliaryDispatchedCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { setExplorationAdmission } from '../../lib/exploration/admissionControl.mjs'
import { readActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { assignExplorationLease } from '../../lib/exploration/leaseAuthority.mjs'
import { deriveDurableFollowup, evaluateControlTickCharter } from '../../lib/exploration/charterAdmission.mjs'
import { publishExplorationCharter, voidUnpublishedCharterReservation } from '../../lib/exploration/charterPublication.mjs'
import { listPendingParentDecisions, submitExplorationDecision, writeParentDecisionReceipt } from '../../lib/exploration/parentDecisionRepository.mjs'
import { assertPublishedParentDecisionSources } from '../../lib/exploration/publicationAdmission.mjs'
import { charter as charterFixture, sha } from './fixtures/charterValidationFixtures.mjs'
import { prepareTerminalCommitFixture } from './fixtures/charterTerminalLifecycleFixture.mjs'
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const readJsonl = async (path) => (await readFile(path, 'utf8')).trim().split('\n').map(JSON.parse)
async function fixture({ mode = 'enforce', exploration = 1 } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-publication-')), scope = { ...charterFixture().scope, fixture_id: 'dossier-save' }
  const requirement = { prerequisite_id: 'fixture-7', scope, reset_epoch: 3, lease_requirements: { account: 'mstr1' } }
  const manifest = { coverage_contract_version: 3, plan_sha256: sha('7'), units: [{ unit_id: 'planned-A', priority: 'P2', initial_status: 'pending', requires: [requirement] }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest)), policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode, plan_digest: manifest.plan_sha256,
    manifest_digest: manifestDigest, budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest,
    bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  await Promise.all([writeFile(join(runDir, 'coverage_execution_manifest.json'), canonicalLeanJson(manifest)),
    writeFile(join(runDir, 'run.json'), canonicalLeanJson({ run_id: policy.run_id })),
    writeFile(join(runDir, 'task.json'), canonicalLeanJson({}))])
  const committed = await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const evidenceRef = 'evidence/lease.json'; await mkdir(join(runDir, 'evidence'), { recursive: true })
  await writeFile(join(runDir, evidenceRef), '{"operator":"qa-owner"}\n'); const evidence = await readFile(join(runDir, evidenceRef))
  const lease = mode === 'enforce' && exploration === 1 ? await assignExplorationLease({ runDir,
    request: { schema_version: 'qbt-exploration-lease-request/v1', run_id: policy.run_id,
      policy_digest: committed.policy_digest, parent_planned_ids: ['planned-A'],
      prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save',
      account: 'mstr1', evidence: { ref: evidenceRef, sha256: sha256Bytes(evidence) } } }) : null
  const fixtureLease = lease ? { lease_id: lease.lease_id, fixture_id: 'dossier-save', account: 'mstr1', reset_epoch: 3 } : charterFixture().fixture_lease
  const proposal = charterFixture({ charter_id: undefined, proposal_digest: undefined, source_fingerprint: undefined,
    generation: undefined, run_id: policy.run_id, base_plan_digest: policy.plan_digest, base_manifest_digest: policy.manifest_digest,
    scope, fixture_lease: fixtureLease })
  return { runDir, manifest, policy, proposal, leaseEvidenceRef: evidenceRef, leaseAssignmentDigest: lease?.receipt_digest }
}
const publicationInput = (files, overrides = {}) => ({ runDir: files.runDir,
  charter: files.proposal, parentPlannedIds: ['planned-A'],
  leaseAssignmentDigest: files.leaseAssignmentDigest, ...overrides })
async function seedDecision(files, rationale) {
  const risk = { ref: 'evidence/risk.md', sha256: sha256Bytes('risk\n') }
  const oracle = { ref: 'evidence/oracle.md', sha256: sha256Bytes('oracle\n') }
  await Promise.all([writeFile(join(files.runDir, risk.ref), 'risk\n'), writeFile(join(files.runDir, oracle.ref), 'oracle\n')])
  const charter = { ...files.proposal, risk: { ...files.proposal.risk, source_ref: risk.ref, source_sha256: risk.sha256 },
    oracle: { ...files.proposal.oracle, source_ref: oracle.ref } }
  const decision = { schema_version: 'qbt-exploration-parent-decision/v1', run_id: files.policy.run_id,
    policy_digest: sha256Bytes(canonicalLeanJson(files.policy)), kind: 'seed', parent_planned_ids: ['planned-A'],
    lease_assignment_digest: files.leaseAssignmentDigest, rationale, source: risk, oracle_source: oracle, charter }
  return { decision, risk }
}
async function settledSeedFollowup() {
  const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
  const { runDir, published } = prepared.files
  await commitAuxiliaryResult({ runDir, auxId: published.aux_id, generation: 1,
    resultFile: prepared.resultFile, publishDisposition: prepared.publishDisposition })
  const charter = await readJson(join(runDir, 'exploration', 'charters', `${published.aux_id}.json`))
  const checkpoint = { schema_version: 'qbt-observation/v1', run_id: charter.run_id,
    unit_id: published.aux_id, kind: 'auxiliary', generation: 1, sequence: 2,
    step_or_check_id: 'exploration', observation_kind: 'hypothesis',
    observed_at: '2026-09-24T06:02:00.000Z', summary: 'Four-row result observed',
    source_fingerprint: charter.source_fingerprint, scope: charter.scope,
    status: 'observed', metric: { kind: 'row_count', value: 4 },
    evidence_refs: ['evidence/four-row.json'], applicability: 'available', known_absence: false }
  const checkpointDigest = sha256Bytes(canonicalLeanJson(checkpoint))
  await appendControllerEvent(runDir, { type: 'checkpoint',
    identity: `${charter.run_id}:${published.aux_id}:1:2`, checkpoint_digest: checkpointDigest,
    ...checkpoint })
  const events = await readControllerEvents(runDir)
  await writeFile(join(runDir, 'auxiliary', published.aux_id, 'attempts', '1',
    'checkpoint_receipt.json'), canonicalLeanJson({ schema_version: 'qbt-checkpoint-receipt/v1',
    generation: 1, highest_contiguous_sequence: 2, event_cursor: events.length,
    rejected_sequences: [] }))
  await unlink(join(runDir, 'auxiliary', published.aux_id, 'attempts', '1',
    'checkpoints', '1.json'))
  const [seed] = await (await import('../../lib/exploration/parentDecisionRepository.mjs'))
    .readParentDecisionRows(runDir)
  const followup = { schema_version: seed.decision.schema_version, run_id: charter.run_id,
    policy_digest: seed.decision.policy_digest, kind: 'followup',
    parent_planned_ids: [...seed.decision.parent_planned_ids],
    lease_assignment_digest: seed.decision.lease_assignment_digest,
    rationale: 'weak_oracle_held', prior_charter_id: published.aux_id,
    checkpoint_digest: checkpointDigest, selected_action_id: 'load-eleven-rows' }
  return { prepared, charter, checkpoint, followup }
}
async function crashFollowupPointer(files, { decision = files.followup,
  mutateProposal = (value) => value, direct = false } = {}) {
  const submitted = await submitExplorationDecision({ runDir: files.prepared.files.runDir,
    decision })
  const crash = new Error('crash after follow-up pointer')
  if (direct) {
    const committed = await readCommittedExecutionPolicy(files.prepared.files.runDir)
    const derived = await deriveDurableFollowup(files.prepared.files.runDir,
      submitted.decision, committed)
    await expect(publishExplorationCharter({ runDir: files.prepared.files.runDir,
      charter: mutateProposal(derived.charter),
      parentPlannedIds: [...submitted.decision.parent_planned_ids],
      leaseAssignmentDigest: submitted.decision.lease_assignment_digest,
      parentDecision: submitted.decision,
      _afterPointer: () => { throw crash } })).rejects.toBe(crash)
  } else {
    await expect(advanceExecutionControl({ runDir: files.prepared.files.runDir,
      publishCharter: (input) => publishExplorationCharter({ ...input,
        _afterPointer: () => { throw crash } }) })).rejects.toBe(crash)
  }
  const pointerNames = await readdir(join(files.prepared.files.runDir, 'exploration', 'commits'))
  const followupName = pointerNames.find((name) => name !== `${files.prepared.files.published.aux_id}.json`)
  return { submitted, auxId: followupName.replace(/\.json$/, ''),
    pointerPath: join(files.prepared.files.runDir, 'exploration', 'commits', followupName) }
}
describe('exploration charter publication', () => {
  it('repairs committed follow-up pointer before live lease hold', async () => {
    const files = await settledSeedFollowup(), crash = await crashFollowupPointer(files)
    const { runDir } = files.prepared.files
    const budgetNames = await readdir(join(runDir, 'exploration', 'action-budgets'))
    await Promise.all([unlink(join(runDir, 'evidence', 'lease.json')),
      unlink(join(runDir, 'evidence', 'parent-risk.md')),
      unlink(join(runDir, 'evidence', 'parent-oracle.md'))])
    await expect(advanceExecutionControl({ runDir })).rejects.toMatchObject({
      code: 'EXPLORATION_LEASE_EVIDENCE_UNAVAILABLE' })
    const receipt = await readJson(join(runDir, 'exploration', 'parent_decisions', 'receipts',
      `${crash.submitted.decision_id}.json`))
    expect(receipt).toMatchObject({ disposition: 'published', aux_id: crash.auxId })
    expect(await readdir(join(runDir, 'exploration', 'action-budgets'))).toEqual(budgetNames)
    expect(await readActionBudget(runDir, files.prepared.files.published.aux_id, 1))
      .toMatchObject({ status: 'settled' })
    await Promise.all([writeFile(join(runDir, 'evidence', 'lease.json'), '{"operator":"qa-owner"}\n'),
      writeFile(join(runDir, 'evidence', 'parent-risk.md'), 'risk\n'),
      writeFile(join(runDir, 'evidence', 'parent-oracle.md'), 'oracle\n')])
    const owner = join(runDir, 'owner')
    const first = await advanceExecutionControl({ runDir, sessionOwnerDir: owner })
    const second = await advanceExecutionControl({ runDir, sessionOwnerDir: owner })
    expect(first.work_ready).toEqual([expect.objectContaining({ request_id:
      `parent-${crash.submitted.decision_id}`, aux_id: crash.auxId })])
    expect(second.work_ready).toEqual([expect.objectContaining({ request_id:
      first.work_ready[0].request_id, aux_id: crash.auxId })])
    await markAuxiliaryDispatchedCli({ runDir, auxId: crash.auxId, attempt: 1,
      subagent: 'qa-scenario-executor', manifestPath: first.work_ready[0].manifest_path,
      session: 'session-1', sessionOwnerDir: owner })
    await expect(advanceExecutionControl({ runDir })).resolves.toMatchObject({ work_ready: [] })
  })

  it.each(['draining', 'budget-unavailable', 'legacy-draining',
    'legacy-budget-unavailable'])(
    'repairs committed follow-up pointer before %s dynamic hold', async (mode) => {
      const files = await settledSeedFollowup(), crash = await crashFollowupPointer(files)
      const { runDir } = files.prepared.files
      if (mode.startsWith('legacy-')) {
        const pointer = await readJson(crash.pointerPath)
        const { parent_decision_id: _parent, ...legacy } = pointer
        await writeFile(crash.pointerPath, canonicalLeanJson(legacy))
      }
      if (mode.endsWith('draining')) await setExplorationAdmission(runDir, 'draining')
      else await writeFile(join(runDir, 'task.json'), '{')
      await advanceExecutionControl({ runDir }).catch(() => null)
      expect(await readJson(join(runDir, 'exploration', 'parent_decisions', 'receipts',
        `${crash.submitted.decision_id}.json`))).toMatchObject({ disposition: 'published',
        aux_id: crash.auxId })
      expect(await readdir(join(runDir, 'exploration', 'action-budgets'))).toHaveLength(2)
    })

  it('repairs committed follow-up pointer before newly runnable P1', async () => {
    const files = await settledSeedFollowup(), crash = await crashFollowupPointer(files)
    const { runDir } = files.prepared.files
    const requiredWork = vi.fn(async () => [{ unit_id: 'planned-A', priority: 'P1',
      runnable: true }])
    const result = await evaluateControlTickCharter({ runDir,
      decision: crash.submitted.decision, committed: await readCommittedExecutionPolicy(runDir),
      controllerEvents: await readControllerEvents(runDir), active: [],
      publishCharter: publishExplorationCharter, readDurableRequiredWork: requiredWork })
    expect(result).toMatchObject({ state: 'admitted', decision_id: crash.submitted.decision_id })
    expect(requiredWork).not.toHaveBeenCalled()
  })

  it('repairs committed follow-up pointer before draining staged checkpoints', async () => {
    const files = await settledSeedFollowup(), crash = await crashFollowupPointer(files)
    const { runDir } = files.prepared.files
    await writeFile(join(runDir, 'auxiliary', files.prepared.files.published.aux_id,
      'attempts', '1', 'checkpoints', '2.json'), '{')
    const result = await evaluateControlTickCharter({ runDir,
      decision: crash.submitted.decision, committed: await readCommittedExecutionPolicy(runDir),
      controllerEvents: await readControllerEvents(runDir), active: [],
      publishCharter: publishExplorationCharter })
    expect(result).toMatchObject({ state: 'admitted', decision_id: crash.submitted.decision_id })
    expect(await readJson(join(runDir, 'exploration', 'parent_decisions', 'receipts',
      `${crash.submitted.decision_id}.json`))).toMatchObject({ disposition: 'published',
      aux_id: crash.auxId })
  })

  it('rejects malformed same-decision pointer before new publication', async () => {
    const files = await settledSeedFollowup(), crash = await crashFollowupPointer(files)
    const { runDir } = files.prepared.files, fakeAuxId = `aux-${sha('f')}`
    await unlink(crash.pointerPath)
    await writeFile(join(runDir, 'exploration', 'commits', `${fakeAuxId}.json`),
      canonicalLeanJson({ schema_version: 'qbt-exploration-commit/v1', aux_id: fakeAuxId,
        parent_decision_id: crash.submitted.decision_id }))
    await expect(evaluateControlTickCharter({ runDir,
      decision: crash.submitted.decision, committed: await readCommittedExecutionPolicy(runDir),
      controllerEvents: await readControllerEvents(runDir), active: [],
      publishCharter: publishExplorationCharter })).rejects.toMatchObject({
      code: 'EXPLORATION_COMMIT_CONFLICT' })
    await expect(readFile(join(runDir, 'exploration', 'parent_decisions', 'receipts',
      `${crash.submitted.decision_id}.json`), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(crash.pointerPath, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it.each([
    ['attempted action', { prior: { status: 'observed', action_id: 'load-eleven-rows' },
      expected: 'full-rebuild' }],
    ['positive control', { prior: { status: 'observed', action_id: 'repeat-four-rows',
      positive_control: true, passed: true }, target: { known_absence: true },
      expected: 'load-eleven-rows' }],
    ['no-information history', { prior: { status: 'no_information',
      action_id: 'repeat-four-rows' }, target: { status: 'no_information' }, expected: null }],
  ])('retains accepted checkpoint history for %s', async (_label, scenario) => {
    const files = await settledSeedFollowup(), { runDir } = files.prepared.files
    const eventsPath = join(runDir, 'control', 'events.jsonl')
    const events = (await readFile(eventsPath, 'utf8')).trim().split('\n').map(JSON.parse)
    const changed = events.map((event) => {
      if (![1, 2].includes(event.sequence)) return event
      const { type, identity, checkpoint_digest: _digest, ...checkpoint } = event
      const patch = event.sequence === 1 ? scenario.prior : scenario.target
      const next = { ...checkpoint, ...patch, applicability: 'available', known_absence:
        event.sequence === 2 ? patch?.known_absence ?? false : false,
      metric: { kind: 'row_count', value: 4 }, evidence_refs: [`evidence/sequence-${event.sequence}.json`] }
      return { type, ...(identity ? { identity } : {}),
        checkpoint_digest: sha256Bytes(canonicalLeanJson(next)), ...next }
    })
    await writeFile(eventsPath, changed.map(canonicalLeanJson).join(''))
    const target = changed.find((event) => event.sequence === 2)
    const committed = await readCommittedExecutionPolicy(runDir)
    const derived = await deriveDurableFollowup(runDir, { ...files.followup,
      checkpoint_digest: target.checkpoint_digest }, committed)
    expect(derived?.next_action?.id ?? null).toBe(scenario.expected)
  })

  it.each(['missing', 'stale', 'rejected', 'generation', 'fingerprint', 'cursor',
    'event-digest', 'prefix-digest', 'prefix-rejected', 'prefix-run', 'prefix-scope',
    'prefix-fingerprint', 'prefix-conflicting-duplicate', 'action', 'rationale',
    'lineage', 'legacy', 'legacy-ambiguous'])(
    'refuses follow-up pointer with invalid checkpoint or derived proposal (%s)', async (mode) => {
      const files = await settledSeedFollowup()
      const forgedDecision = mode === 'action' ? { ...files.followup,
        selected_action_id: 'forged-action' } : mode === 'rationale'
        ? { ...files.followup, rationale: 'forged rationale' } : files.followup
      const forgedLineage = (proposal) => ({ ...proposal,
        lineage: { ...proposal.lineage, parent_charter_id: `aux-${sha('f')}` } })
      const crash = await crashFollowupPointer(files, {
        decision: forgedDecision, direct: ['action', 'rationale', 'lineage'].includes(mode),
        mutateProposal: mode === 'lineage' ? forgedLineage : (value) => value })
      const { runDir } = files.prepared.files
      const receiptPath = join(runDir, 'auxiliary', files.prepared.files.published.aux_id,
        'attempts', '1', 'checkpoint_receipt.json')
      const receipt = await readJson(receiptPath)
      if (mode === 'missing') await unlink(receiptPath)
      if (mode === 'stale') await writeFile(receiptPath, canonicalLeanJson({ ...receipt,
        highest_contiguous_sequence: 1 }))
      if (mode === 'rejected') await writeFile(receiptPath, canonicalLeanJson({ ...receipt,
        rejected_sequences: [{ sequence: 2, reason: 'invalid' }] }))
      if (mode === 'generation') await writeFile(receiptPath, canonicalLeanJson({ ...receipt,
        generation: 2 }))
      if (mode === 'cursor') await writeFile(receiptPath, canonicalLeanJson({ ...receipt,
        event_cursor: 999 }))
      if (mode === 'prefix-rejected') await writeFile(receiptPath, canonicalLeanJson({
        ...receipt, rejected_sequences: [{ sequence: 1, reason: 'invalid' }] }))
      if (mode === 'prefix-conflicting-duplicate') {
        const eventsPath = join(runDir, 'control', 'events.jsonl')
        const events = (await readFile(eventsPath, 'utf8')).trim().split('\n').map(JSON.parse)
        const prior = events.find((event) => event.sequence === 1)
        await writeFile(eventsPath, [...events, { ...prior,
          checkpoint_digest: sha('f') }].map(canonicalLeanJson).join(''))
        await writeFile(receiptPath, canonicalLeanJson({ ...receipt,
          event_cursor: events.length + 1 }))
      }
      if (['fingerprint', 'event-digest', 'prefix-digest', 'prefix-run', 'prefix-scope',
        'prefix-fingerprint'].includes(mode)) {
        const eventsPath = join(runDir, 'control', 'events.jsonl')
        const events = (await readFile(eventsPath, 'utf8')).trim().split('\n').map(JSON.parse)
        const targetSequence = mode.startsWith('prefix-') ? 1 : 2
        const changed = events.map((event) => {
          if (event.sequence !== targetSequence) return event
          if (['event-digest', 'prefix-digest'].includes(mode)) return {
            ...event, checkpoint_digest: sha('f') }
          const { type, identity, checkpoint_digest: _digest, ...checkpoint } = event
          const altered = mode.includes('fingerprint') ? { ...checkpoint,
            source_fingerprint: sha('f') } : mode === 'prefix-run'
            ? { ...checkpoint, run_id: 'foreign-run' } : { ...checkpoint,
              scope: { ...checkpoint.scope, account: 'foreign' } }
          return { type, ...(identity ? { identity } : {}),
            checkpoint_digest: sha256Bytes(canonicalLeanJson(altered)), ...altered }
        })
        await writeFile(eventsPath, changed.map(canonicalLeanJson).join(''))
      }
      const pointer = await readJson(crash.pointerPath)
      if (mode.startsWith('legacy')) {
        const { parent_decision_id: _parent, ...legacy } = pointer
        await writeFile(crash.pointerPath, canonicalLeanJson(legacy))
        if (mode === 'legacy') await writeFile(receiptPath, canonicalLeanJson({ ...receipt,
          event_cursor: 999 }))
        else await submitExplorationDecision({ runDir, decision: { ...files.followup,
          rationale: 'ambiguous pending follow-up' } })
      }
      const charter = await readJson(join(runDir, 'exploration', 'charters', `${crash.auxId}.json`))
      const { charter_id: _id, proposal_digest: _proposal, source_fingerprint: _source,
        generation: _generation, ...proposal } = charter
      const parentDecision = crash.submitted.decision
      const supplied = proposal
      await expect(publishExplorationCharter({ runDir, charter: supplied,
        parentPlannedIds: [...parentDecision.parent_planned_ids],
        leaseAssignmentDigest: parentDecision.lease_assignment_digest,
        parentDecision, _drainCheckpoints: async () => {} })).rejects.toBeTruthy()
      await expect(readFile(join(runDir, 'exploration', 'parent_decisions', 'receipts',
        `${crash.submitted.decision_id}.json`), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    })
  it('repairs pointer-first crash receipt despite lost lease evidence', async () => {
    const files = await fixture(), { decision } = await seedDecision(files, 'Probe pointer replay')
    const first = await submitExplorationDecision({ runDir: files.runDir, decision })
    const second = await submitExplorationDecision({ runDir: files.runDir, decision: { ...decision, rationale: 'Different parent decision' } })
    const committed = await readCommittedExecutionPolicy(files.runDir), crash = new Error('crash after pointer')
    const evaluate = (decision, publishCharter = publishExplorationCharter) => evaluateControlTickCharter({
      runDir: files.runDir, decision, committed, controllerEvents: [], active: [], publishCharter })
    await expect(evaluate(first.decision, (input) => publishExplorationCharter({ ...input, _afterPointer: () => { throw crash } }))).rejects.toBe(crash)
    const [pointerName] = await (await import('node:fs/promises')).readdir(join(files.runDir, 'exploration', 'commits'))
    const auxId = pointerName.replace(/\.json$/, ''), pointerPath = join(files.runDir, 'exploration', 'commits', pointerName), pointer = await readJson(pointerPath)
    expect(pointer).toMatchObject({ parent_decision_id: first.decision_id })
    const { parent_decision_id: _decisionId, ...legacyPointer } = pointer
    await writeFile(pointerPath, canonicalLeanJson(legacyPointer))
    await unlink(join(files.runDir, files.leaseEvidenceRef))
    await expect(evaluate(first.decision)).rejects.toMatchObject({ code: 'EXPLORATION_COMMIT_CONFLICT' })
    await expect(readFile(join(files.runDir, 'exploration', 'parent_decisions', 'receipts', `${first.decision_id}.json`), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await writeParentDecisionReceipt(files.runDir, { decision_id: second.decision_id, sequence: second.sequence, disposition: 'rejected', authority_digest: sha('d'), reason: 'superseded' })
    await expect(evaluate(first.decision)).resolves.toMatchObject({ state: 'admitted', decision_id: first.decision_id,
      publication_receipt: { status: 'repaired', aux_id: auxId } })
    expect(await readJson(join(files.runDir, 'exploration', 'parent_decisions', 'receipts', `${first.decision_id}.json`))).toMatchObject({ disposition: 'published', aux_id: auxId })
    await expect(assertPublishedParentDecisionSources({ runDir: files.runDir, auxId })).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_EVIDENCE_UNAVAILABLE' })
    await writeFile(join(files.runDir, files.leaseEvidenceRef), '{"operator":"qa-owner"}\n')
    await expect(assertPublishedParentDecisionSources({ runDir: files.runDir, auxId })).resolves.toMatchObject({ decision: { decision_id: first.decision_id } })
    await expect(evaluate(second.decision)).rejects.toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_RECEIPT_CONFLICT' })
  })
  it('repairs a pointer-first crash receipt before holding work for lost seed sources', async () => {
    const files = await fixture(), { decision, risk } = await seedDecision(files, 'Probe pointer replay with missing source')
    const submitted = await submitExplorationDecision({ runDir: files.runDir, decision })
    const crash = new Error('crash after pointer')
    await expect(advanceExecutionControl({ runDir: files.runDir, publishCharter: (input) =>
      publishExplorationCharter({ ...input, _afterPointer: () => { throw crash } }) })).rejects.toBe(crash)
    await unlink(join(files.runDir, risk.ref))
    await expect(advanceExecutionControl({ runDir: files.runDir })).rejects.toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_SOURCE_INVALID' })
    expect(await listPendingParentDecisions(files.runDir)).toEqual([])
    const receipt = await readJson(join(files.runDir, 'exploration', 'parent_decisions', 'receipts', `${submitted.decision_id}.json`))
    expect(receipt).toMatchObject({ disposition: 'published' })
    await writeFile(join(files.runDir, risk.ref), 'risk\n')
    const released = await advanceExecutionControl({ runDir: files.runDir })
    expect(released.work_ready).toEqual([expect.objectContaining({ request_id: `parent-${submitted.decision_id}`, generation: 1 })])
  })
  it('publishes one authoritative charter pointer after reservation and repairs one-sided crashes', async () => {
    const files = await fixture(), manifestBefore = await readFile(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')
    let reservationReceipt, reservations = 0
    const afterReservation = (receipt) => {
      expect(existsSync(join(files.runDir, '.dispatch-advance.lock'))).toBe(true); expect(existsSync(join(files.runDir, '.commit.lock'))).toBe(true)
      expect(existsSync(join(files.runDir, 'exploration', 'commits', `${receipt.aux_id}.json`))).toBe(false)
      expect(existsSync(join(files.runDir, 'exploration', 'charters', `${receipt.aux_id}.json`))).toBe(true); expect(existsSync(join(files.runDir, 'auxiliary', receipt.aux_id, 'manifest.json'))).toBe(true)
      reservationReceipt = receipt; reservations += 1
    }
    const crash = new Error('crash after one projection'); await expect(publishExplorationCharter(publicationInput(files, { _afterReservation: afterReservation,
      _afterCharterLog: () => { throw crash } }))).rejects.toBe(crash)
    const pointerNames = (await import('node:fs/promises')).readdir(join(files.runDir, 'exploration', 'commits'))
    expect(await pointerNames).toHaveLength(1)
    const auxId = (await pointerNames).at(0).replace(/\.json$/, ''),
      pointerPath = join(files.runDir, 'exploration', 'commits', `${auxId}.json`),
      pointer = await readJson(pointerPath)
    expect(pointer).toMatchObject({ schema_version: 'qbt-exploration-commit/v1', aux_id: auxId,
      base_policy_digest: sha256Bytes(canonicalLeanJson(files.policy)),
      reservation_identity: { aux_id: auxId, generation: 1,
        reservation_digest: reservationReceipt.reservation_digest } })
    expect(reservationReceipt).toMatchObject({ authority_version: 2, aux_id: auxId, generation: 1, status: 'reserved' })
    expect(reservations).toBe(1); expect(await readJsonl(join(files.runDir, 'exploration', 'manifest.jsonl'))).toHaveLength(1)
    await expect(readFile(join(files.runDir, 'control', 'auxiliary_manifest.jsonl'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await setExplorationAdmission(files.runDir, 'draining'); const repaired = await publishExplorationCharter(publicationInput(files))
    expect(repaired).toMatchObject({ status: 'repaired', aux_id: auxId, generation: 1,
      booking_handoff: { aux_id: auxId, generation: 1, commit_path: pointerPath } })
    expect(reservations).toBe(1); expect(await readJsonl(join(files.runDir, 'exploration', 'manifest.jsonl'))).toHaveLength(1)
    expect(await readJsonl(join(files.runDir, 'control', 'auxiliary_manifest.jsonl'))).toHaveLength(1)
    const frozen = await readJson(join(files.runDir, 'auxiliary', auxId, 'manifest.json'))
    expect(frozen.body).toMatchObject({ base_plan_digest: files.policy.plan_digest, base_manifest_digest: files.policy.manifest_digest,
      prerequisite_ids: ['fixture-7'], fixture_lease: files.proposal.fixture_lease,
      lease_assignment_digest: files.leaseAssignmentDigest, lease_requirements: { account: 'mstr1' } })
    expect(frozen.lease_requirements).toEqual({ account: 'mstr1' }); expect((await readJson(join(files.runDir, 'exploration', 'charters', `${auxId}.json`))).charter_id).toBe(auxId)
    expect(await readFile(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe(manifestBefore)
    expect(existsSync(join(files.runDir, 'dispatch', `auxiliary-${auxId}.json`))).toBe(false)
  })
  it('voids a prepointer reservation only with exact no-booking and no-actor proof', async () => {
    const files = await fixture(), crash = new Error('crash before pointer')
    await expect(publishExplorationCharter(publicationInput(files, { plannedUsage: [], clock: () => 0,
      _afterReservation: () => { throw crash } }))).rejects.toBe(crash)
    const [name] = await (await import('node:fs/promises')).readdir(join(files.runDir, 'exploration', 'charters'))
    const auxId = name.replace(/\.json$/, '')
    const voided = await voidUnpublishedCharterReservation({ runDir: files.runDir, auxId, generation: 1, clock: () => 1 })
    expect(voided).toMatchObject({ status: 'voided', aux_id: auxId, generation: 1, browser_binding_state: 'unbound' })
    await expect(readFile(join(files.runDir, 'exploration', 'commits', `${auxId}.json`), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    const held = await fixture(); await expect(publishExplorationCharter(publicationInput(held, { plannedUsage: [], clock: () => 0,
      _afterReservation: () => { throw crash } }))).rejects.toBe(crash)
    const [heldName] = await (await import('node:fs/promises')).readdir(join(held.runDir, 'exploration', 'charters'))
    const heldAuxId = heldName.replace(/\.json$/, '')
    await mkdir(join(held.runDir, 'dispatch'), { recursive: true }); await writeFile(join(held.runDir, 'dispatch', 'stage_pool_requests.json'),
      canonicalLeanJson([{ stage: 'execution', unit_kind: 'auxiliary', unit_id: heldAuxId, generation: 1 }]))
    await expect(voidUnpublishedCharterReservation({ runDir: held.runDir, auxId: heldAuxId,
      generation: 1, clock: () => 1 })).rejects.toMatchObject({ code: 'ACTION_BUDGET_VOID_UNSAFE' })
  })
  it('reuses a durable prepointer reservation after a crash', async () => {
    const files = await fixture(), crash = new Error('crash after reserve')
    await expect(publishExplorationCharter(publicationInput(files, { plannedUsage: [], clock: () => 0,
      _afterReservation: () => { throw crash } }))).rejects.toBe(crash)
    const published = await publishExplorationCharter(publicationInput(files, { plannedUsage: [], clock: () => 1 }))
    const budget = await readJson(join(files.runDir, 'exploration', 'action-budgets', `${published.aux_id}-1.json`))
    expect(published).toMatchObject({ status: 'published', generation: 1 })
    expect(published.pointer.reservation_identity.reservation_digest).toBe(budget.reservation_digest)
    expect(budget).toMatchObject({ status: 'reserved', browser_binding_state: 'unbound' })
  })
  it('fails closed without operator opt-in and rejects child-owned charter identity', async () => {
    const disabled = await fixture({ mode: 'off', exploration: 0 }), reserve = vi.fn()
    await expect(publishExplorationCharter(publicationInput(disabled, { reserveActionBudget: reserve })))
      .rejects.toMatchObject({ code: 'EXPLORATION_POLICY_AUTHORITY_INVALID' })
    expect(reserve).not.toHaveBeenCalled(); const enabled = await fixture()
    await expect(publishExplorationCharter(publicationInput(enabled, {
      charter: { ...enabled.proposal, charter_id: `aux-${'f'.repeat(64)}` },
      reserveActionBudget: reserve })))
      .rejects.toMatchObject({ code: 'EXPLORATION_PROPOSAL_IDENTITY_INVALID' })
    expect(reserve).not.toHaveBeenCalled()
    const draining = await fixture(); await setExplorationAdmission(draining.runDir, 'draining')
    await expect(publishExplorationCharter(publicationInput(draining, { reserveActionBudget: reserve })))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_DRAINING' })
    expect(reserve).not.toHaveBeenCalled()
  })
  it('hands an unbound reservation to booking without publishing a dispatch', async () => {
    const files = await fixture(), published = await publishExplorationCharter(publicationInput(files,
      { plannedUsage: [], clock: () => 0 }))
    const budget = await readJson(join(files.runDir, 'exploration', 'action-budgets', `${published.aux_id}-1.json`))
    expect(published).toMatchObject({ status: 'published', generation: 1,
      booking_handoff: { aux_id: published.aux_id, generation: 1 } })
    expect(budget).toMatchObject({ status: 'reserved', browser_binding_state: 'unbound',
      browser_authority: null })
    expect(published.pointer.reservation_identity.reservation_digest).toBe(budget.reservation_digest)
    expect(existsSync(join(files.runDir, 'dispatch', `auxiliary-${published.aux_id}.json`))).toBe(false)
  })
  it('rejects child prerequisite and lease claims absent from committed authority', async () => {
    const files = await fixture(), reserve = vi.fn(async (input) => ({ status: 'reserved', aux_id: input.auxId,
      generation: input.generation, reservation_digest: sha('9'),
      browser_binding_state: 'unbound', browser_authority: null }))
    const forged = { ...files.proposal, prerequisite_ids: ['forged-prerequisite'],
      scope: { ...files.proposal.scope, prerequisite_ids: ['forged-prerequisite'],
        account: 'child-account' },
      fixture_lease: { ...files.proposal.fixture_lease, account: 'child-account' } }
    await expect(publishExplorationCharter(publicationInput(files, { charter: forged, leaseRequirements: { account: 'other-account' },
      reserveActionBudget: reserve }))).rejects.toMatchObject({ code: 'EXPLORATION_LEASE_AUTHORITY_INVALID' })
    expect(reserve).not.toHaveBeenCalled()
  })
})
