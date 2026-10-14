import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { auxiliaryProposalDigest } from '../../../lib/execution-control/auxiliaryIdentity.mjs'
import { validateExplorationAuxiliaryWork } from '../../../lib/execution-control/auxiliaryWork.mjs'
import { dispatchIdentity } from '../../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import { actionBudgetReservationDigest } from '../../../lib/run-reporting/usageTiming.mjs'
import { charter as charterFixture } from './charterValidationFixtures.mjs'
const json = (path, value) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, canonicalLeanJson(value)) }
const budget = (id, status, receipt = null) => {
  const draft = { schema_version: 'qbt-exploration-action-budget/v1', aux_id: id, generation: 1,
    status, planned_active_seconds: 0, allowance_seconds: 600, reserved_seconds: 300,
    reserved_at: '2026-09-24T00:00:00.000Z', deadline: '2026-09-24T00:05:00.000Z',
    permits_total: 12, permits: status === 'settled' ? [{ sequence: 1,
      consumed_at: '2026-09-24T00:00:01.000Z', timeout_seconds: 30,
      completed_at: '2026-09-24T00:00:02.000Z' }] : [],
    browser_binding_state: status === 'settled' ? 'bound' : 'unbound',
    browser_authority: status === 'settled' ? { authority_digest: 'a'.repeat(64) } : null,
    ...(status === 'settled' ? { spent_seconds: 12, refunded_seconds: 288,
      terminal_receipt_sha256: sha256Bytes(canonicalLeanJson(receipt)) } : {}) }
  return { ...draft, reservation_digest: actionBudgetReservationDigest(draft) }
}
export function pointerFixture() {
  const runDir = mkdtempSync(join(tmpdir(), 'qbt-charter-risk-live-'))
  json(join(runDir, 'task.json'), { run_id: 'run-1', scenarios: [] })
  json(join(runDir, 'run.json'), { run_id: 'run-1' })
  const scope = charterFixture().scope, requirement = { prerequisite_id: 'fixture-7', scope,
    reset_epoch: 3, lease_requirements: {} }
  const manifest = { coverage_contract_version: 3, plan_sha256: '7'.repeat(64),
    units: [{ unit_id: 'planned-A', initial_status: 'pending', requires: [requirement] }] }
  json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  json(join(runDir, 'coverage_v3_unit_journal.json'), { events: [] })
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: manifest.plan_sha256, manifest_digest: sha256Bytes(canonicalLeanJson(manifest)),
    budgets: { exploration: 1 } }, bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: manifest.plan_sha256, manifest_digest: sha256Bytes(canonicalLeanJson(manifest)),
    bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  const policyDigest = sha256Bytes(canonicalLeanJson(policy))
  const bindingsDigest = sha256Bytes(canonicalLeanJson(bindings))
  const prepared = join(runDir, 'context', 'execution-policy-prepared')
  const policyPath = join(prepared, `policy-${policyDigest}.json`)
  const bindingsPath = join(prepared, `bindings-${bindingsDigest}.json`)
  json(policyPath, policy)
  json(bindingsPath, bindings)
  json(join(runDir, 'context', 'execution_policy_commit.json'), {
    schema_version: 'qbt-execution-policy-commit/v1', status: 'committed',
    publication_source: 'operator',
    policy_path: join('context', 'execution-policy-prepared', `policy-${policyDigest}.json`),
    bindings_path: join('context', 'execution-policy-prepared', `bindings-${bindingsDigest}.json`),
    policy_digest: policyDigest, bindings_digest: bindingsDigest })
  const authority = (label, applicability, reason) => {
    const lineage = { seed_id: `seed-${label}`, parent_charter_id: null, depth: 0, followup_count: 0 }
    const seed = charterFixture({ run_id: 'run-1', base_plan_digest: policy.plan_digest,
      base_manifest_digest: policy.manifest_digest, lineage })
    const envelope = { schema_version: 'qbt-auxiliary/v1', run_id: 'run-1', subtype: 'exploration',
      scope: seed.scope, reset_epoch: seed.reset_epoch, parent_planned_ids: ['planned-A'],
      body: { oracle: seed.oracle, base_plan_digest: policy.plan_digest,
        base_manifest_digest: policy.manifest_digest,
        parent_requirement_ids: seed.parent_requirement_ids,
        prerequisite_ids: seed.prerequisite_ids,
        risk_source: { ref: seed.risk.source_ref, sha256: seed.risk.source_sha256 },
        fixture_lease: seed.fixture_lease, lineage }, budgets: {
        max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {} }
    const auxiliary = validateExplorationAuxiliaryWork({ ...envelope,
      proposal_digest: auxiliaryProposalDigest(envelope) })
    const charter = charterFixture({ charter_id: auxiliary.aux_id, run_id: auxiliary.run_id,
      proposal_digest: auxiliary.proposal_digest, source_fingerprint: auxiliary.source_fingerprint,
      generation: 1, base_plan_digest: policy.plan_digest,
      base_manifest_digest: policy.manifest_digest, lineage, applicability,
      ...(reason ? { applicability_reason: reason } : {}) })
    return { id: auxiliary.aux_id, charter, auxiliary }
  }
  const terminal = authority('terminal', 'available')
  const unavailable = authority('unavailable', 'unavailable', 'feature_absent')
  const terminalId = terminal.id, unavailableId = unavailable.id
  const evidence = [`auxiliary/${terminal.id}/attempts/1/evidence/finding.json`]
  json(join(runDir, evidence[0]), { observed: 'saved value is stale' })
  const fingerprint = terminal.auxiliary.source_fingerprint
  const result = { schema_version: 'qbt-auxiliary-result/v1', aux_id: terminalId,
    generation: 1, outcome: 'failed', evidence_refs: evidence,
    started_at: '2026-09-24T00:00:00.000Z', finished_at: '2026-09-24T00:00:12.000Z',
    run_id: 'run-1', proposal_digest: terminal.auxiliary.proposal_digest,
    source_fingerprint: fingerprint, scope: terminal.auxiliary.scope,
    reset_epoch: terminal.auxiliary.reset_epoch,
    behavioral_candidates: [{ schema_version: 'qbt-behavioral-candidate/v1', source: 'exploration',
      oracle: { description: 'Saved value remains current', source_ref: 'spec#save' },
      expected_behavior: 'Saved value remains current', observed_behavior: 'Saved value is stale',
      reproduction_steps: ['Save', 'Reopen'], evidence_refs: evidence,
      execution: { run_id: 'run-1', unit_kind: 'auxiliary', unit_id: terminalId,
        generation: 1, source_fingerprint: fingerprint },
      scope: terminal.auxiliary.scope,
      confirmation: 'candidate' }] }
  const receipt = { schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: terminalId,
    generation: 1, outcome: 'failed', finished_at: result.finished_at,
    canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)),
    dispatch_identity: dispatchIdentity({ kind: 'auxiliary', unitId: terminalId,
      generation: 1, requestDigest: 'e'.repeat(64) }),
    actor: null, screenshot_basenames: [], screenshots: [] }
  const terminalBudget = budget(terminalId, 'settled', receipt)
  const unavailableBudget = budget(unavailableId, 'reserved')
  const writePointer = (id, charter, auxiliaryRow, budgetRow) => json(join(runDir,
    'exploration', 'commits', `${id}.json`), { schema_version: 'qbt-exploration-commit/v1',
    aux_id: id, proposal_digest: auxiliaryRow.proposal_digest,
    base_policy_digest: policyDigest,
    charter_digest: sha256Bytes(canonicalLeanJson(charter)),
    auxiliary_digest: sha256Bytes(canonicalLeanJson(auxiliaryRow)),
    reservation_identity: { aux_id: id, generation: 1,
      reservation_digest: budgetRow.reservation_digest } })
  for (const [row, budgetRow] of [[terminal, terminalBudget], [unavailable, unavailableBudget]]) {
    const { id, charter, auxiliary: auxiliaryRow } = row
    json(join(runDir, 'exploration', 'charters', `${id}.json`), charter)
    json(join(runDir, 'auxiliary', id, 'manifest.json'), auxiliaryRow)
    json(join(runDir, 'exploration', 'action-budgets', `${id}-1.json`), budgetRow)
    writePointer(id, charter, auxiliaryRow, budgetRow)
  }
  json(join(runDir, 'auxiliary', terminalId, 'result.json'), result)
  json(join(runDir, 'auxiliary', terminalId, 'attempts', '1', 'terminal_actor_receipt.json'), receipt)
  const disposition = { schema_version: 'qbt-exploration-risk-disposition/v1',
    charter_id: terminalId, generation: 1, disposition: 'finding', outcome: 'failed',
    result_sha256: receipt.canonical_result_sha256, evidence_refs: evidence, planned_credit: false }
  const identity = { aux_id: terminalId, generation: 1, result_sha256: disposition.result_sha256 }
  const record = { ...disposition, record_id: sha256Bytes(canonicalLeanJson(identity)) }
  writeFileSync(join(runDir, 'exploration', 'risk_journal.jsonl'), `${canonicalLeanJson(record)}`)
  return { runDir, record, terminal, unavailable, result, receipt }
}
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
export function rewriteContent(files, row, kind, value) {
  const contentPath = kind === 'charter'
    ? join(files.runDir, 'exploration', 'charters', `${row.id}.json`)
    : join(files.runDir, 'auxiliary', row.id, 'manifest.json')
  json(contentPath, value)
  const pointerPath = join(files.runDir, 'exploration', 'commits', `${row.id}.json`)
  const pointer = readJson(pointerPath), field = `${kind}_digest`
  json(pointerPath, { ...pointer, [field]: sha256Bytes(canonicalLeanJson(value)) })
}
export function rewriteTerminal(files, result, { disposition: risk = files.record.disposition } = {}) {
  const resultPath = join(files.runDir, 'auxiliary', files.terminal.id, 'result.json')
  const receiptPath = join(files.runDir, 'auxiliary', files.terminal.id, 'attempts', '1',
    'terminal_actor_receipt.json')
  const receipt = { ...files.receipt, outcome: result.outcome, finished_at: result.finished_at,
    canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)) }
  json(resultPath, result); json(receiptPath, receipt)
  const budgetPath = join(files.runDir, 'exploration', 'action-budgets', `${files.terminal.id}-1.json`)
  json(budgetPath, { ...readJson(budgetPath),
    terminal_receipt_sha256: sha256Bytes(canonicalLeanJson(receipt)) })
  const disposition = { ...files.record, disposition: risk, outcome: result.outcome,
    result_sha256: receipt.canonical_result_sha256, evidence_refs: result.evidence_refs ?? [] }
  const identity = { aux_id: files.terminal.id, generation: 1,
    result_sha256: disposition.result_sha256 }
  writeFileSync(join(files.runDir, 'exploration', 'risk_journal.jsonl'), canonicalLeanJson({
    ...disposition, record_id: sha256Bytes(canonicalLeanJson(identity)) }))
}
