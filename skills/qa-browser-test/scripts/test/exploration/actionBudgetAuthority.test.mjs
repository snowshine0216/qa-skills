import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import { bindActionBudgetBrowserAuthority, consumeActionPermit, reserveActionBudget,
  voidUncommittedActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { commitPlannedActiveReceipt, freezePlannedResult,
  readExactTerminalEvent } from '../../lib/unit-commit/plannedActiveReceipt.mjs'
import { cli as runStageCli } from '../execution-control/fixtures/policyAuthorityFixture.mjs'

const plannedUsage = [{ kind: 'scenario', completed: true, duration_ms: 3_600_000,
  timing_source: 'executor_span' }]
const authority = { session: 'qa-run-charter', session_owner_dir: '/checkout' }
async function seedBudgetAuthority(runDir) {
  const manifest = { coverage_contract_version: 3, plan_sha256: '7'.repeat(64),
    units: [{ unit_id: 'planned-A' }] }
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1',
    mode: 'enforce', plan_digest: manifest.plan_sha256,
    manifest_digest: sha256Bytes(canonicalLeanJson(manifest)), budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest, bindings: [] }
  const policyPath = join(runDir, 'context', 'policy.json')
  const bindingsPath = join(runDir, 'context', 'bindings.json')
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), canonicalLeanJson(manifest))
  await writeFile(join(runDir, 'run.json'), canonicalLeanJson({ run_id: 'run-1' }))
  await writeFile(join(runDir, 'task.json'), canonicalLeanJson({}))
  await writeFile(policyPath, canonicalLeanJson(policy))
  await writeFile(bindingsPath, canonicalLeanJson(bindings))
  const adoption = runStageCli(runDir, 'adopt-execution-policy',
    '--policy-file', policyPath, '--bindings-file', bindingsPath)
  if (adoption.status !== 0) throw new Error(adoption.stderr || 'policy adoption failed')
  const result = { scenario_id: 'planned-A', status: 'pass',
    started_at: '2026-09-24T00:00:00.000Z', completed_at: '2026-09-24T01:00:00.000Z' }
  const frozen = await freezePlannedResult({ runDir, kind: 'scenario',
    unitId: 'planned-A', generation: 1, result })
  await appendEvent(runDir, { kind: 'scenario_end', stage: 'execution', attempt: 1,
    id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
    timestamp: result.completed_at, canonical_result_sha256: frozen.resultDigest })
  const terminalEvent = await readExactTerminalEvent({ runDir, kind: 'scenario',
    unitId: 'planned-A', generation: 1, resultDigest: frozen.resultDigest })
  await commitPlannedActiveReceipt({ runDir, kind: 'scenario', unitId: 'planned-A',
    generation: 1, frozenResult: result, resultDigest: frozen.resultDigest,
    terminalEvent, meta: {} })
}
async function seedBooking({ runDir, auxId, generation }) {
  await mkdir(join(runDir, 'dispatch'), { recursive: true })
  await writeFile(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'run-1', pw_session_name: authority.session,
  }))
  const path = join(runDir, 'dispatch', 'stage_pool_requests.json')
  await writeFile(path, JSON.stringify([{ stage: 'execution', unit_kind: 'auxiliary',
    unit_id: auxId, generation, session: authority.session,
    session_owner_dir: authority.session_owner_dir,
    dispatch_identity: dispatchIdentity({ kind: 'auxiliary', unitId: auxId, generation,
      requestDigest: sha256Bytes(canonicalLeanJson({ aux_id: auxId, generation })) }) }]))
}

describe('two-phase action budget authority', () => {
  it('reserves before booking and binds exact browser authority after dispatch', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-two-phase-'))
    const input = { runDir, auxId: 'charter-1', generation: 1,
      plannedUsage: [{ ...plannedUsage[0], duration_ms: 1_000 }], clock: () => 0 }
    await seedBudgetAuthority(runDir)
    const before = Date.now()
    const unbound = await reserveActionBudget(input)
    expect(unbound).toMatchObject({ status: 'reserved', browser_binding_state: 'unbound',
      browser_authority: null, planned_active_seconds: 3_600,
      reservation_digest: expect.stringMatching(/^[a-f0-9]{64}$/) })
    expect(Date.parse(unbound.reserved_at)).toBeGreaterThanOrEqual(before)
    expect(unbound.reserved_at).not.toBe('1970-01-01T00:00:00.000Z')
    await expect(consumeActionPermit({ ...input, clock: () => 1 }))
      .rejects.toMatchObject({ code: 'ACTION_GATEWAY_AUTHORITY_UNBOUND' })

    await seedBooking(input)
    const bound = await bindActionBudgetBrowserAuthority(input)
    expect(bound).toMatchObject({ browser_binding_state: 'bound', browser_authority: {
      executable: 'playwright-cli', session: authority.session,
      session_owner_dir: authority.session_owner_dir } })
    await expect(bindActionBudgetBrowserAuthority(input)).resolves.toEqual(bound)
    const ledgerPath = join(runDir, 'dispatch', 'stage_pool_requests.json')
    const ledger = JSON.parse(await readFile(ledgerPath, 'utf8'))
    await writeFile(ledgerPath, JSON.stringify([{ ...ledger[0], session: 'foreign-session' }]))
    await expect(bindActionBudgetBrowserAuthority(input))
      .rejects.toMatchObject({ code: 'ACTION_GATEWAY_AUTHORITY_CONFLICT' })
  })

  it('voids only an uncommitted unbooked reservation with no actor or start', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-void-'))
    const input = { runDir, auxId: 'charter-1', generation: 1,
      plannedUsage: [{ ...plannedUsage[0], duration_ms: 1_000 }], clock: () => 0 }
    await seedBudgetAuthority(runDir)
    await reserveActionBudget(input)
    const voided = await voidUncommittedActionBudget({ ...input, clock: () => 1 })
    expect(voided).toMatchObject({ status: 'voided', spent_seconds: 0,
      refunded_seconds: 300, void_receipt: { no_pointer: true, no_booking: true,
        no_actor_or_start: true, no_lease: true } })
    await expect(voidUncommittedActionBudget({ ...input, clock: () => 1 })).resolves.toEqual(voided)

    const blockedDir = await mkdtemp(join(tmpdir(), 'qbt-action-void-blocked-'))
    const blocked = { ...input, runDir: blockedDir }
    await seedBudgetAuthority(blockedDir)
    await reserveActionBudget(blocked)
    await mkdir(join(blockedDir, 'exploration', 'commits'), { recursive: true })
    await writeFile(join(blockedDir, 'exploration', 'commits', 'charter-1.json'), '{}')
    await expect(voidUncommittedActionBudget({ ...blocked, clock: () => 1 }))
      .rejects.toMatchObject({ code: 'ACTION_BUDGET_VOID_UNSAFE' })
  })
})
