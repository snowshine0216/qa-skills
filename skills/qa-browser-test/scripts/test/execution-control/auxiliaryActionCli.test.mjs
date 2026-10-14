import { mkdir, mkdtemp, readFile, unlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { bindActionBudgetBrowserAuthority, consumeActionPermit, readActionBudget,
  reserveActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { runAuxiliaryActionCli } from '../../lib/execution-control/auxiliaryActionCli.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'

const authority = { executable: 'playwright-cli', session: 'qa-run-charter',
  session_owner_dir: '/checkout' }
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-gateway-'))
  const manifest = { coverage_contract_version: 3, plan_sha256: '7'.repeat(64), units: [] }
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: manifest.plan_sha256, manifest_digest: sha256Bytes(canonicalLeanJson(manifest)),
    budgets: { exploration: 1 } }
  await mkdir(join(runDir, 'dispatch'), { recursive: true })
  await Promise.all([writeFile(join(runDir, 'coverage_execution_manifest.json'), canonicalLeanJson(manifest)),
    writeFile(join(runDir, 'run.json'), canonicalLeanJson({ run_id: 'run-1', pw_session_name: authority.session })),
    writeFile(join(runDir, 'task.json'), canonicalLeanJson({ run_id: 'run-1', scenarios: [] }))])
  await commitExecutionPolicy({ runDir, policy, publicationSource: 'operator', bindings: {
    schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: policy.plan_digest,
    manifest_digest: policy.manifest_digest, bindings: [] } })
  await writeFile(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([{
    stage: 'execution', unit_kind: 'auxiliary', unit_id: 'charter-1', generation: 1,
    session: authority.session, session_owner_dir: authority.session_owner_dir,
    dispatch_identity: dispatchIdentity({ kind: 'auxiliary', unitId: 'charter-1',
      generation: 1, requestDigest: 'a'.repeat(64) }),
  }]))
  const reservation = await reserveActionBudget({ runDir, auxId: 'charter-1', generation: 1 })
  await bindActionBudgetBrowserAuthority({ runDir, auxId: 'charter-1', generation: 1 })
  const attempt = join(runDir, 'auxiliary', 'charter-1', 'attempts', '1')
  const checkpoint = { schema_version: 'qbt-observation/v1', run_id: 'run-1',
    unit_id: 'charter-1', kind: 'auxiliary',
    generation: 1, sequence: 1 }
  const response = { generation: 1, decision_sequence: 1, decision_id: 'decision-1',
    decision: 'continue', evidence_cursor: 1 }
  const ack = { generation: 1, decision_sequence: 1, decision_id: 'decision-1' }
  await mkdir(join(attempt, 'checkpoints'), { recursive: true })
  await writeFile(join(attempt, 'checkpoints', '1.json'), canonicalLeanJson(checkpoint))
  await writeFile(join(attempt, 'checkpoint_receipt.json'), canonicalLeanJson({
    generation: 1, highest_contiguous_sequence: 1, event_cursor: 1 }))
  await writeFile(join(attempt, 'control_response.json'), canonicalLeanJson(response))
  await mkdir(join(attempt, 'control_acks'), { recursive: true })
  await writeFile(join(attempt, 'control_acks', '1.json'), canonicalLeanJson(ack))
  await appendControllerEvent(runDir, { schema_version: 'qbt-controller-event/v1',
    type: 'checkpoint', identity: 'run-1:charter-1:1:1',
    checkpoint_digest: sha256Bytes(canonicalLeanJson(checkpoint)), ...checkpoint })
  const now = Date.parse(reservation.reserved_at)
  return { runDir, now, clock: () => now, actionSequence: 1,
    routeClaimDigest: sha256Bytes('claim-1') }
}

describe('auxiliary action CLI gateway', () => {
  it('durably consumes a permit before pinned argv invocation', async () => {
    const f = await fixture()
    const invoke = vi.fn(async (input) => {
      expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toHaveLength(1)
      expect(existsSync(join(f.runDir, '.commit.lock'))).toBe(false)
      return { status: 0, stdout: 'ok', stderr: '' }
    })
    const result = await runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      sessionName: 'qa-run-charter', sessionOwnerDir: '/checkout', argv: ['snapshot'], invoke,
      clock: () => f.now })
    expect(invoke).toHaveBeenCalledWith({ bin: 'playwright-cli',
      argv: ['-s=qa-run-charter', 'snapshot'], cwd: '/checkout', timeoutMs: 30_000 })
    expect(result).toMatchObject({ status: 0, permit_sequence: 1, timed_out: false })
  })

  it('holds later action while prior permit outcome is unknown', async () => {
    const f = await fixture()
    await consumeActionPermit({ ...f, auxId: 'charter-1', generation: 1 })
    const invoke = vi.fn()

    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      actionSequence: 2, routeClaimDigest: sha256Bytes('claim-2'),
      argv: ['snapshot'], invoke })).rejects.toMatchObject({ code: 'ACTION_PERMIT_LATCHED' })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('requests termination when exact replay finds an in-flight permit', async () => {
    const f = await fixture()
    await consumeActionPermit({ ...f, auxId: 'charter-1', generation: 1 })
    const requestTermination = vi.fn(async () => ({
      termination_request_digest: 'f'.repeat(64),
    }))

    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], requestTermination })).rejects.toMatchObject({
        code: 'ACTION_INVOCATION_OUTCOME_PENDING',
      })
    expect(requestTermination).toHaveBeenCalledOnce()
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits[0])
      .toMatchObject({ invocation_outcome: null, termination_request_state: 'requested',
        termination_request_digest: 'f'.repeat(64) })
  })

  it('retries in-flight termination after its first request fails', async () => {
    const f = await fixture()
    await consumeActionPermit({ ...f, auxId: 'charter-1', generation: 1 })
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], requestTermination: vi.fn(async () => { throw new Error('offline') }) }))
      .rejects.toMatchObject({ code: 'ACTION_INVOCATION_OUTCOME_PENDING' })
    const requestTermination = vi.fn(async () => ({ termination_request_digest: 'f'.repeat(64) }))

    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], requestTermination })).rejects.toMatchObject({
        code: 'ACTION_INVOCATION_OUTCOME_PENDING',
      })
    expect(requestTermination).toHaveBeenCalledOnce()
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits[0])
      .toMatchObject({ invocation_outcome: null, termination_request_state: 'requested' })
  })

  it('replays success with exit status zero', async () => {
    const f = await fixture()
    const invoke = vi.fn(async () => ({ status: 0, stdout: 'ok', stderr: '' }))
    const input = { ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], invoke }
    await runAuxiliaryActionCli(input)

    await expect(runAuxiliaryActionCli(input)).resolves.toMatchObject({
      status: 0, signal: null, error_code: null, outcome: 'succeeded',
    })
    expect(invoke).toHaveBeenCalledOnce()
  })

  it('refuses a missing ack before consuming a permit or invoking', async () => {
    const f = await fixture()
    await unlink(join(f.runDir, 'auxiliary', 'charter-1', 'attempts', '1',
      'control_acks', '1.json'))
    const invoke = vi.fn()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], invoke })).rejects.toMatchObject({
        code: 'ACTION_CONTROL_AUTHORITY_INVALID',
      })
    expect(invoke).not.toHaveBeenCalled()
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })

  it('consumes await refusal and requires a newer checkpoint before the next action', async () => {
    const f = await fixture()
    const responsePath = join(f.runDir, 'auxiliary', 'charter-1', 'attempts', '1',
      'control_response.json')
    const response = JSON.parse(await readFile(responsePath, 'utf8'))
    await writeFile(responsePath, canonicalLeanJson({ ...response, decision: 'await' }))
    const invoke = vi.fn()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], invoke })).resolves.toMatchObject({ outcome: 'refused',
        checkpoint_sequence: 1 })
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], actionSequence: 2, routeClaimDigest: sha256Bytes('claim-2'), invoke }))
      .rejects.toMatchObject({ code: 'ACTION_CONTROL_AUTHORITY_INVALID' })
    expect(invoke).not.toHaveBeenCalled()
  })

  it.each([
    ['nonzero exit', 'nonzero_exit', { status: 9, stdout: '', stderr: 'failed' },
      { exit_status: 9, signal: null, error_code: null }],
    ['signal-only exit', 'nonzero_exit', { status: null, signal: 'SIGKILL' },
      { exit_status: null, signal: 'SIGKILL', error_code: null }],
    ['coded spawn failure', 'spawn_failed', { status: null,
      error: Object.assign(new Error('missing'), { code: 'ENOENT' }) },
    { exit_status: null, signal: null, error_code: 'ENOENT' }],
    ['uncoded thrown spawn failure', 'spawn_failed', new Error('missing executable'),
      { exit_status: null, signal: null, error_code: 'ERR_SPAWN_FAILED' }],
  ])('records truthful %s tuple', async (_label, outcome, resultOrError, tuple) => {
    const f = await fixture()
    const invoke = resultOrError instanceof Error
      ? vi.fn(async () => { throw resultOrError }) : vi.fn(async () => resultOrError)
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], invoke })).resolves.toMatchObject({ outcome,
        status: tuple.exit_status, signal: tuple.signal, error_code: tuple.error_code })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits[0])
      .toMatchObject({ invocation_outcome: outcome, termination_request_state: 'not_required',
        ...tuple })
  })

  it('rejects compound mutating evaluation before consuming a permit', async () => {
    const f = await fixture()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      sessionName: 'qa-run-charter', sessionOwnerDir: '/checkout',
      argv: ['eval', '() => { document.body.innerHTML = "x"; location.reload() }'],
      invoke: vi.fn() })).rejects.toMatchObject({ code: 'ACTION_ARGV_UNSAFE' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })

  it('consumes a timed-out permit, requests termination, and records overshoot', async () => {
    const f = await fixture()
    const requestTermination = vi.fn(async () => ({ termination_request_digest: 'f'.repeat(64) }))
    const times = [f.now, f.now + 32_000]
    const result = await runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      sessionName: 'qa-run-charter', sessionOwnerDir: '/checkout', argv: ['snapshot'],
      invoke: vi.fn(async () => ({ status: null, stdout: '', stderr: '',
        error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) })),
      requestTermination, clock: () => times.shift() })
    expect(result).toMatchObject({ timed_out: true, overshoot_seconds: 2 })
    expect(requestTermination).toHaveBeenCalledWith(expect.objectContaining({
      auxId: 'charter-1', generation: 1, reason: 'action_timeout', permitSequence: 1,
    }))
    const budget = await readActionBudget(f.runDir, 'charter-1', 1)
    expect(budget.permits[0]).toMatchObject({ timed_out: true, overshoot_seconds: 2,
      invocation_outcome: 'timed_out', termination_request_state: 'requested' })
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], actionSequence: 2, routeClaimDigest: sha256Bytes('claim-2'),
      invoke: vi.fn() })).rejects.toMatchObject({ code: 'ACTION_PERMIT_LATCHED' })
  })

  it('uses the gateway clock and rejects an expired action despite caller now zero', async () => {
    const f = await fixture()
    const invoke = vi.fn()
    await expect(runAuxiliaryActionCli({ ...f, now: 0, clock: () => f.now + 301_000,
      auxId: 'charter-1', generation: 1, sessionName: authority.session,
      sessionOwnerDir: authority.session_owner_dir, argv: ['snapshot'], invoke }))
      .rejects.toMatchObject({ code: 'ACTION_DEADLINE_EXPIRED' })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('rejects caller executable session and owner that differ from frozen authority', async () => {
    const f = await fixture()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      browserCliPath: '/bin/echo', sessionName: 'attacker', sessionOwnerDir: '/tmp',
      argv: ['snapshot'], invoke: vi.fn() }))
      .rejects.toMatchObject({ code: 'ACTION_GATEWAY_AUTHORITY_MISMATCH' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })

  it('rejects comma-expression mutating eval before consuming a permit', async () => {
    const f = await fixture()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      sessionName: authority.session, sessionOwnerDir: authority.session_owner_dir,
      argv: ['eval', '() => (a.click(), b.remove())'], invoke: vi.fn() }))
      .rejects.toMatchObject({ code: 'ACTION_ARGV_UNSAFE' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })

  it('rejects compound eval syntax even when mutation method is not blocklisted', async () => {
    const f = await fixture()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['eval', "() => (a.setAttribute('x','1'), b.setAttribute('y','2'))"],
      invoke: vi.fn() })).rejects.toMatchObject({ code: 'ACTION_ARGV_UNSAFE' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })

  it('rejects toggleAttribute mutation with alternate operator syntax', async () => {
    const f = await fixture()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['eval', "() => a.toggleAttribute('x') + b.toggleAttribute('y')"],
      invoke: vi.fn() })).rejects.toMatchObject({ code: 'ACTION_ARGV_UNSAFE' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })

  it.each([
    ['run-code mutator', ['run-code', '() => node.replaceWith(copy)']],
    ['unparsed eval observation', ['eval', '() => document.title']],
  ])('rejects %s until an approved script parser exists', async (_label, argv) => {
    const f = await fixture()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv, invoke: vi.fn() })).rejects.toMatchObject({ code: 'ACTION_ARGV_UNSAFE' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })

  it('persists timeout outcome when termination request fails and surfaces a warning', async () => {
    const f = await fixture()
    const times = [f.now, f.now + 32_000]
    const invoke = vi.fn(async () => ({ status: null,
      error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) }))
    const result = await runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      sessionName: authority.session, sessionOwnerDir: authority.session_owner_dir,
      argv: ['snapshot'], clock: () => times.shift(),
      invoke,
      requestTermination: vi.fn(async () => { throw new Error('termination unavailable') }) })
    expect(result).toMatchObject({ timed_out: true, overshoot_seconds: 2,
      termination_warning: 'termination unavailable' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits[0])
      .toMatchObject({ timed_out: true, overshoot_seconds: 2,
        termination_request_state: 'request_failed' })
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], invoke, requestTermination: vi.fn(async () => ({
        termination_request_digest: 'e'.repeat(64) })) })).resolves.toMatchObject({
          outcome: 'timed_out', termination_request_state: 'requested',
        })
    expect(invoke).toHaveBeenCalledOnce()
  })

  it('preserves timeout error code while repairing a failed termination request', async () => {
    const f = await fixture()
    const times = [f.now, f.now + 32_000]
    const input = { ...f, auxId: 'charter-1', generation: 1, argv: ['snapshot'],
      clock: () => times.shift(), invoke: vi.fn(async () => ({ status: null,
        error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) })) }
    await runAuxiliaryActionCli({ ...input,
      requestTermination: vi.fn(async () => { throw new Error('unavailable') }) })

    await expect(runAuxiliaryActionCli({ ...input, requestTermination: vi.fn(async () => ({
      termination_request_digest: 'e'.repeat(64),
    })) })).resolves.toMatchObject({ error_code: 'ETIMEDOUT',
      termination_request_state: 'requested' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits[0])
      .toMatchObject({ error_code: 'ETIMEDOUT', termination_request_state: 'requested' })
  })

  it('persists timeout then fails closed when termination adapter is missing', async () => {
    const f = await fixture()
    const times = [f.now, f.now + 32_000]
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], clock: () => times.shift(),
      invoke: vi.fn(async () => ({ status: null,
        error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) })) }))
      .rejects.toMatchObject({ code: 'ACTION_TERMINATION_ADAPTER_MISSING' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits[0])
      .toMatchObject({ timed_out: true, overshoot_seconds: 2 })
  })

  it('refuses an expired trusted deadline before permit consumption', async () => {
    const f = await fixture()
    const invoke = vi.fn()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], clock: () => f.now + 301_000, invoke }))
      .rejects.toMatchObject({ code: 'ACTION_DEADLINE_EXPIRED' })
    expect(invoke).not.toHaveBeenCalled()
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })

  it('rejects modified stored browser authority against durable run and dispatch booking', async () => {
    const f = await fixture()
    const budgetPath = join(f.runDir, 'exploration', 'action-budgets', 'charter-1-1.json')
    const budget = JSON.parse(await readFile(budgetPath, 'utf8'))
    await writeFile(budgetPath, JSON.stringify({ ...budget, browser_authority: {
      executable: '/bin/echo', session: 'foreign', session_owner_dir: '/tmp',
    } }))
    const invoke = vi.fn()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv: ['snapshot'], invoke })).rejects.toMatchObject({
        code: 'ACTION_GATEWAY_AUTHORITY_MISMATCH',
      })
    expect(invoke).not.toHaveBeenCalled()
  })

  it.each([
    ['duplicate short session', ['-s=foreign', 'snapshot']],
    ['duplicate long session', ['--session=foreign', 'snapshot']],
    ['global kill', ['kill-all']],
    ['global close', ['close-all']],
  ])('rejects %s before consuming a permit', async (_label, argv) => {
    const f = await fixture()
    await expect(runAuxiliaryActionCli({ ...f, auxId: 'charter-1', generation: 1,
      argv, invoke: vi.fn() })).rejects.toMatchObject({ code: 'ACTION_ARGV_UNSAFE' })
    expect((await readActionBudget(f.runDir, 'charter-1', 1)).permits).toEqual([])
  })
})
