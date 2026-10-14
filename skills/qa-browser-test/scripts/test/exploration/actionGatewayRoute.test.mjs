import { mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { parseArgs } from '../../lib/pipeline/cliArgs.mjs'
import { dispatchDirectVerb } from '../../lib/pipeline/directVerbs.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const AUX_ID = `aux-${'a'.repeat(64)}`
async function fixture(argv = ['snapshot'], generation = 1) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-route-'))
  const actionArgvFile = join(runDir, 'auxiliary', AUX_ID, 'attempts', String(generation),
    'actions', 'action-1.json')
  await mkdir(join(actionArgvFile, '..'), { recursive: true })
  await writeFile(actionArgvFile, `${JSON.stringify(argv)}\n`)
  return { runDir, actionArgvFile }
}

describe('public exploration action gateway route', () => {
  it('routes receipted exploration browser action through the public CLI', async () => {
    const files = await fixture(['snapshot', '--filename', 'after.png'], 2)
    const opts = parseArgs(['run-exploration-action', files.runDir,
      '--aux-id', AUX_ID, '--generation', '2',
      '--action-argv-file', files.actionArgvFile])
    const gateway = vi.fn(async () => ({ status: 0, permit_sequence: 1,
      timed_out: false, overshoot_seconds: 0 }))

    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway }))
      .resolves.toBe(true)
    expect(gateway).toHaveBeenCalledOnce()
    expect(gateway).toHaveBeenCalledWith(expect.objectContaining({ runDir: files.runDir, auxId: AUX_ID,
      generation: 2, argv: ['snapshot', '--filename', 'after.png'],
      actionSequence: 1, routeClaimDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
      requestTermination: expect.any(Function) }))
    expect(opts).not.toHaveProperty('browserCliPath')
    expect(opts).not.toHaveProperty('sessionOwnerDir')
    expect(opts).not.toHaveProperty('session')
  })

  it.each([
    [[], 'ACTION_ROUTE_ARGV_INVALID'],
    [['snapshot'], 'ACTION_ROUTE_OVERRIDE_FORBIDDEN', ['--session', 'attacker']],
    [['snapshot'], 'ACTION_ROUTE_OVERRIDE_FORBIDDEN', ['--session-owner-dir', '/tmp']],
    [['snapshot'], 'ACTION_ROUTE_OVERRIDE_FORBIDDEN', ['--browser-cli-path', '/bin/echo']],
    [['snapshot'], 'ACTION_ROUTE_GENERATION_INVALID', ['--generation', '0']],
  ])('fails closed on invalid public input %#', async (argv, code, extra = []) => {
    const files = await fixture(argv)
    const args = ['run-exploration-action', files.runDir, '--aux-id', AUX_ID,
      '--generation', '1', '--action-argv-file', files.actionArgvFile, ...extra]
    const gateway = vi.fn()
    await expect(dispatchDirectVerb(parseArgs(args), { runAuxiliaryActionCli: gateway }))
      .rejects.toMatchObject({ code })
    expect(gateway).not.toHaveBeenCalled()
  })

  it.each([
    [['--generation', '1', '--action-argv-file', '$FILE'], 'ACTION_ROUTE_IDENTITY_INVALID'],
    [['--aux-id', AUX_ID, '--action-argv-file', '$FILE'], 'ACTION_ROUTE_GENERATION_INVALID'],
    [['--aux-id', AUX_ID, '--generation', '1'], 'ACTION_ROUTE_ARGV_INVALID'],
  ])('rejects missing required flags %#', async (flags, code) => {
    const files = await fixture()
    const argv = flags.map((value) => value === '$FILE'
      ? files.actionArgvFile : value)
    await expect(dispatchDirectVerb(parseArgs(
      ['run-exploration-action', files.runDir, ...argv]), { runAuxiliaryActionCli: vi.fn() }))
      .rejects.toMatchObject({ code })
  })

  it.each(['ACTION_PERMIT_EXHAUSTED', 'ACTION_DEADLINE_EXPIRED',
    'ACTION_GATEWAY_AUTHORITY_MISMATCH'])(
    'preserves underlying gateway rejection %s without direct browser credit', async (code) => {
      const files = await fixture()
      const gateway = vi.fn(async () => { throw Object.assign(new Error(code), { code }) })
      const opts = parseArgs(['run-exploration-action', files.runDir,
        '--aux-id', AUX_ID, '--generation', '1',
        '--action-argv-file', files.actionArgvFile])
      await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway }))
        .rejects.toMatchObject({ code })
      expect(gateway).toHaveBeenCalledOnce()
    },
  )

  it.each([
    ['relative/run', `aux-${'a'.repeat(64)}`, 'ACTION_ROUTE_IDENTITY_INVALID'],
    ['/tmp/run/../run', `aux-${'a'.repeat(64)}`, 'ACTION_ROUTE_IDENTITY_INVALID'],
    ['/tmp/run', 'x', 'ACTION_ROUTE_IDENTITY_INVALID'],
  ])('rejects noncanonical route identity %#', async (runDir, auxId, code) => {
    await expect(dispatchDirectVerb({ stage: 'run-exploration-action', runDir, auxId,
      generation: '1', actionArgvFile: '/tmp/action-1.json' }, { runAuxiliaryActionCli: vi.fn() }))
      .rejects.toMatchObject({ code })
  })

  it('rejects outside and symlinked argv files', async () => {
    const files = await fixture()
    const outside = join(files.runDir, 'outside.json')
    await writeFile(outside, '["snapshot"]')
    const linked = join(files.runDir, 'auxiliary', AUX_ID, 'attempts', '1',
      'actions', 'action-2.json')
    await symlink(outside, linked)
    for (const actionArgvFile of [outside, linked]) {
      await expect(dispatchDirectVerb({ stage: 'run-exploration-action', runDir: files.runDir,
        auxId: AUX_ID, generation: '1', actionArgvFile }, { runAuxiliaryActionCli: vi.fn() }))
        .rejects.toMatchObject({ code: 'ACTION_ROUTE_ARGV_INVALID' })
    }
  })

  it('binds argv bytes durably once before gateway forwarding', async () => {
    const files = await fixture()
    const auxId = `aux-${'a'.repeat(64)}`
    const actionArgvFile = join(files.runDir, 'auxiliary', auxId, 'attempts', '2',
      'actions', 'action-1.json')
    await mkdir(join(actionArgvFile, '..'), { recursive: true })
    await writeFile(actionArgvFile, '["snapshot"]\n')
    const gateway = vi.fn(async () => ({ status: 0, permit_sequence: 1 }))
    const opts = { stage: 'run-exploration-action', runDir: files.runDir,
      auxId, generation: '2', actionArgvFile }
    await dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway })
    const receipt = JSON.parse(await readFile(`${actionArgvFile}.route-receipt.json`, 'utf8'))
    expect(receipt).toMatchObject({ aux_id: auxId, generation: 2,
      argv_sha256: sha256Bytes('["snapshot"]\n'), permit_sequence: 1,
      schema_version: 'qbt-exploration-action-route-receipt/v2', outcome: 'succeeded' })
    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway }))
      .rejects.toMatchObject({ code: 'ACTION_ROUTE_ARGV_REPLAYED' })
    expect(gateway).toHaveBeenCalledOnce()
  })

  it('retries an exact unreceipted claim after pre-permit authority repair', async () => {
    const files = await fixture()
    const opts = { stage: 'run-exploration-action', runDir: files.runDir,
      auxId: AUX_ID, generation: '1', actionArgvFile: files.actionArgvFile }
    const unavailable = vi.fn(async () => { throw Object.assign(new Error('missing ack'), {
      code: 'ACTION_CONTROL_AUTHORITY_INVALID' }) })
    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: unavailable }))
      .rejects.toMatchObject({ code: 'ACTION_CONTROL_AUTHORITY_INVALID' })
    const repaired = vi.fn(async () => ({ status: 0, permit_sequence: 1,
      outcome: 'succeeded', termination_request_state: 'not_required' }))
    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: repaired })).resolves.toBe(true)
    expect(unavailable).toHaveBeenCalledOnce()
    expect(repaired).toHaveBeenCalledOnce()
  })

  it.each([
    ['nonzero_exit', { status: 7, error_code: null }, 'ACTION_BROWSER_NONZERO'],
    ['spawn_failed', { status: null, error_code: 'ENOENT' }, 'ACTION_BROWSER_SPAWN_FAILED'],
    ['timed_out', { status: null, error_code: 'ETIMEDOUT',
      termination_request_state: 'requested' }, 'ACTION_BROWSER_TIMED_OUT'],
  ])('writes truthful v2 %s receipt and exits nonzero', async (outcome, patch, code) => {
    const files = await fixture()
    const gateway = vi.fn(async () => ({ permit_sequence: 1, outcome,
      checkpoint_sequence: 1, authority_digest: 'a'.repeat(64),
      permit_outcome_digest: 'b'.repeat(64), termination_request_state: 'not_required',
      ...patch }))
    const opts = { stage: 'run-exploration-action', runDir: files.runDir,
      auxId: AUX_ID, generation: '1', actionArgvFile: files.actionArgvFile }
    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway }))
      .rejects.toMatchObject({ code })
    expect(JSON.parse(await readFile(`${files.actionArgvFile}.route-receipt.json`, 'utf8')))
      .toMatchObject({ outcome, exit_status: patch.status,
        error_code: patch.error_code, permit_sequence: 1 })
  })

  it('persists permit sequence mismatch and denies retry', async () => {
    const files = await fixture(['snapshot'])
    const actionArgvFile = join(files.runDir, 'auxiliary', AUX_ID, 'attempts', '1',
      'actions', 'action-2.json')
    await writeFile(actionArgvFile, '["snapshot"]')
    const gateway = vi.fn(async () => ({ status: 0, permit_sequence: 1 }))
    const opts = { stage: 'run-exploration-action', runDir: files.runDir,
      auxId: AUX_ID, generation: '1', actionArgvFile }
    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway }))
      .rejects.toMatchObject({ code: 'ACTION_ROUTE_SEQUENCE_MISMATCH' })
    expect(JSON.parse(await readFile(`${actionArgvFile}.route-receipt.json`, 'utf8')))
      .toMatchObject({ schema_version: 'qbt-exploration-action-route-receipt/v2',
        outcome: 'refused', permit_sequence: null,
        error_code: 'ACTION_ROUTE_SEQUENCE_MISMATCH' })
    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway }))
      .rejects.toMatchObject({ code: 'ACTION_ROUTE_ARGV_REPLAYED' })
    expect(gateway).toHaveBeenCalledOnce()
  })

  it('latches no-permit action sequence refusal across filenames', async () => {
    const files = await fixture(['snapshot'])
    const wrongFile = join(files.runDir, 'auxiliary', AUX_ID, 'attempts', '1',
      'actions', 'action-2.json')
    await writeFile(wrongFile, '["snapshot"]')
    const gateway = vi.fn(async () => { throw Object.assign(new Error('sequence mismatch'), {
      code: 'ACTION_ROUTE_SEQUENCE_MISMATCH' }) })
    const route = (actionArgvFile) => ({ stage: 'run-exploration-action',
      runDir: files.runDir, auxId: AUX_ID, generation: '1', actionArgvFile })

    await expect(dispatchDirectVerb(route(wrongFile), { runAuxiliaryActionCli: gateway }))
      .rejects.toMatchObject({ code: 'ACTION_ROUTE_SEQUENCE_MISMATCH' })
    await expect(dispatchDirectVerb(route(files.actionArgvFile), {
      runAuxiliaryActionCli: gateway })).rejects.toMatchObject({
        code: 'ACTION_ROUTE_SEQUENCE_MISMATCH',
      })
    expect(gateway).toHaveBeenCalledOnce()
  })

  it('repairs timeout termination request through public exact retry', async () => {
    const files = await fixture()
    const results = [{ permit_sequence: 1, outcome: 'timed_out', status: null,
      checkpoint_sequence: 1, authority_digest: 'a'.repeat(64),
      permit_outcome_digest: 'b'.repeat(64), error_code: 'ETIMEDOUT',
      termination_request_state: 'request_failed', termination_request_digest: null },
    { permit_sequence: 1, outcome: 'timed_out', status: null,
      checkpoint_sequence: 1, authority_digest: 'a'.repeat(64),
      permit_outcome_digest: 'c'.repeat(64), error_code: 'ETIMEDOUT',
      termination_request_state: 'requested', termination_request_digest: 'd'.repeat(64) }]
    const gateway = vi.fn(async () => results.shift())
    const opts = { stage: 'run-exploration-action', runDir: files.runDir,
      auxId: AUX_ID, generation: '1', actionArgvFile: files.actionArgvFile }

    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway }))
      .rejects.toMatchObject({ code: 'ACTION_BROWSER_TIMED_OUT' })
    await expect(dispatchDirectVerb(opts, { runAuxiliaryActionCli: gateway }))
      .rejects.toMatchObject({ code: 'ACTION_BROWSER_TIMED_OUT' })
    expect(gateway).toHaveBeenCalledTimes(2)
    expect(JSON.parse(await readFile(`${files.actionArgvFile}.route-receipt.json`, 'utf8')))
      .toMatchObject({ termination_request_state: 'requested',
        termination_request_digest: 'd'.repeat(64), permit_outcome_digest: 'c'.repeat(64) })
  })

  it.each([
    ['duplicate session', ['snapshot', '-s=evil']],
    ['session flag', ['snapshot', '--session', 'evil']],
    ['global kill', ['kill-all']],
    ['global close', ['close-all']],
  ])('rejects forbidden argv authority: %s', async (_label, argv) => {
    const files = await fixture(argv)
    const gateway = vi.fn()
    await expect(dispatchDirectVerb({ stage: 'run-exploration-action', runDir: files.runDir,
      auxId: AUX_ID, generation: '1', actionArgvFile: files.actionArgvFile },
    { runAuxiliaryActionCli: gateway })).rejects.toMatchObject({ code: 'ACTION_ROUTE_ARGV_INVALID' })
    expect(gateway).not.toHaveBeenCalled()
  })
})
