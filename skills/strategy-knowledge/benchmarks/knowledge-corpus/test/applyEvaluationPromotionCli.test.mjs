import { spawnSync } from 'node:child_process'
import { mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { prepareEvaluationPromotionApply } from '../lib/evaluationPromotionApply.mjs'
import { createEvaluationPromotionApplyClaim } from '../lib/evaluationPromotionApplyClaim.mjs'
import { createCliApplyFixture } from './helpers/evaluationPromotionApplyCliFixture.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const script = join(import.meta.dirname, '..', 'scripts', 'apply-evaluation-promotion.mjs')
const roots = []
const run = args => {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  const lines = result.stdout.split('\n')
  const body = result.stdout ? JSON.parse(result.stdout.trimEnd()) : null
  return { ...result, body, lines }
}
const fixture = async options => {
  const value = await createCliApplyFixture(options)
  roots.push(value.root)
  return value
}
const expectEnvelope = result => {
  expect(result.stdout).toBe(`${JSON.stringify(result.body)}\n`)
  expect(result.lines).toHaveLength(2)
  expect(result.lines[1]).toBe('')
}
const files = async root => (await readdir(root, { recursive: true })).toSorted()

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('apply evaluation promotion CLI contract', () => {
  it('runs the real apply boundary and emits one flat durable success envelope per invocation', { timeout: 45000 }, async () => {
    const subject = await fixture()
    const before = await subject.targetBytes()

    const applied = run(subject.args)
    const reconciled = run(subject.args)

    expect(applied.status).toBe(0)
    expect(applied.body).toEqual({
      ok: true, status: 'applied-to-worktree', attempt_id: expect.stringMatching(/^apply-[a-f0-9]{64}$/),
      target_file: subject.targetFile, resulting_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
    })
    expect(reconciled.status).toBe(0)
    expect(reconciled.body).toEqual({ ...applied.body, status: 'already-applied' })
    expect(await subject.targetBytes()).not.toBe(before)
    expectEnvelope(applied)
    expectEnvelope(reconciled)
  })

  it.each([
    ['missing options', subject => []],
    ['missing value', subject => ['--state-root', subject.stateRoot, '--promotion', '--repo-root', subject.repoRoot]],
    ['repeated option', subject => [...subject.args, '--promotion', 'promotion-other']],
    ['unknown option', subject => [...subject.args, '--target-file', subject.targetFile]],
    ['positional argument', subject => [...subject.args, 'unexpected']],
    ['empty value', subject => ['--state-root', subject.stateRoot, '--promotion', '', '--repo-root', subject.repoRoot]],
    ['malformed option', subject => [`--state-root=${subject.stateRoot}`, '--promotion', 'promotion-cli', '--repo-root', subject.repoRoot]],
  ])('rejects %s with exit 1, one JSON error, and no filesystem mutation', async (_label, argsFor) => {
    const subject = await fixture()
    const beforeTarget = await subject.targetBytes()
    const beforeState = await files(subject.stateRoot)

    const result = run(argsFor(subject))

    expect(result.status).toBe(1)
    expect(result.body).toEqual({
      ok: false,
      error: {
        code: 'INVALID_EVALUATION_INPUT', message: expect.any(String), retryable: false,
        details: expect.any(Object),
      },
    })
    expect(await subject.targetBytes()).toBe(beforeTarget)
    expect(await files(subject.stateRoot)).toEqual(beforeState)
    expectEnvelope(result)
  })

  it.each([
    ['absolute positional token', subject => [...subject.args, join(subject.root, 'private-positional')]],
    ['unknown option containing a private path', subject => [
      ...subject.args, `--packet=${join(subject.root, 'private-packet.json')}`,
    ]],
  ])('does not disclose an %s in usage-error stdout', async (_label, argsFor) => {
    const subject = await fixture()
    const privatePath = join(subject.root, _label.startsWith('absolute') ? 'private-positional' : 'private-packet.json')

    const result = run(argsFor(subject))

    expect(result.status).toBe(1)
    expect(result.body.error).toMatchObject({ code: 'INVALID_EVALUATION_INPUT', retryable: false })
    expect(result.stdout).not.toContain(privatePath)
    expectEnvelope(result)
  })

  it('maps unsafe worktrees to exit 2 without leaking the rejected absolute path', async () => {
    const subject = await fixture()
    const unsafe = join(subject.root, 'missing-private-worktree')
    const args = [...subject.args.slice(0, -1), unsafe]

    const result = run(args)

    expect(result.status).toBe(2)
    expect(result.body.error).toMatchObject({ code: 'APPLY_TARGET_UNSAFE', retryable: false })
    expect(result.stdout).not.toContain(unsafe)
    expectEnvelope(result)
  })

  it.each([
    ['terminal decision', { decision: 'rejected' }, null, 'PROMOTION_DECISION_TERMINAL'],
    ['stale governed base', {}, async subject => {
      const changed = JSON.parse(await subject.targetBytes())
      changed.cases[0].query = 'changed after approval'
      await writeFile(subject.targetFile, JSON.stringify(changed))
    }, 'GOVERNED_BASE_STALE'],
    ['new-case collision', { kind: 'new', otherSuiteCollision: true }, null, 'NEW_CASE_ID_COLLISION'],
  ])('maps %s to exit 3 with its planned domain code', async (_label, options, arrange, code) => {
    const subject = await fixture(options)
    await arrange?.(subject)

    const result = run(subject.args)

    expect(result.status).toBe(3)
    expect(result.body.error).toMatchObject({ code, retryable: false })
    expectEnvelope(result)
  })

  it('maps a live apply owner and a write conflict to exit 3 without losing retryability', { timeout: 65000 }, async () => {
    const live = await fixture()
    const prepared = await prepareEvaluationPromotionApply({
      stateRoot: live.stateRoot, promotionId: 'promotion-cli', repoRoot: live.repoRoot,
    })
    const claim = await createEvaluationPromotionApplyClaim({ stateRoot: live.stateRoot, prepared }, { host: hostname() })
    const lease = await claim.acquire()
    try {
      const inProgress = run(live.args)
      expect(inProgress.status).toBe(3)
      expect(inProgress.body.error).toMatchObject({ code: 'APPLY_IN_PROGRESS', retryable: true })
      expectEnvelope(inProgress)
    } finally { await lease.release() }

    const conflict = await fixture()
    expect(run(conflict.args).status).toBe(0)
    await writeFile(conflict.targetFile, `${await readFile(conflict.targetFile, 'utf8')}\n`)
    const result = run(conflict.args)
    expect(result.status).toBe(3)
    expect(result.body.error).toMatchObject({ code: 'APPLY_WRITE_CONFLICT', retryable: false })
    expectEnvelope(result)
  })

  it('emits only the approved nested owner identity for an unverifiable cross-host claim', async () => {
    const subject = await fixture()
    const prepared = await prepareEvaluationPromotionApply({
      stateRoot: subject.stateRoot, promotionId: 'promotion-cli', repoRoot: subject.repoRoot,
    })
    const claim = await createEvaluationPromotionApplyClaim({ stateRoot: subject.stateRoot, prepared }, {
      host: 'foreign-host', pid: 424242, processStart: 'foreign-process-start',
      now: () => '2026-08-06T04:00:00.000Z', token: () => 'private-claim-token',
    })
    const lease = await claim.acquire()
    try {
      const result = run(subject.args)

      expect(result.status).toBe(3)
      expect(result.body).toEqual({
        ok: false,
        error: {
          code: 'APPLY_CLAIM_OWNER_UNVERIFIABLE',
          message: expect.any(String), retryable: false,
          details: {
            owner: {
              host: 'foreign-host', pid: 424242, process_start: 'foreign-process-start',
              started_at: '2026-08-06T04:00:00.000Z', promotion_id: 'promotion-cli',
              attempt_id: claim.identity.attempt_id,
            },
          },
        },
      })
      expect(result.stdout).not.toContain('private-claim-token')
      expect(result.stdout).not.toContain(subject.stateRoot)
      expect(result.stdout).not.toContain(subject.repoRoot)
      expectEnvelope(result)
    } finally { await lease.release() }
  })

  it('maps journal persistence failure to exit 4 and keeps absolute state paths out of the error', async () => {
    const subject = await fixture()
    const outside = join(subject.root, 'outside-journal')
    await mkdir(outside)
    await symlink(outside, join(subject.stateRoot, 'journal'))

    const result = run(subject.args)

    expect(result.status).toBe(4)
    expect(result.body.error).toMatchObject({ code: 'APPLY_PERSISTENCE_FAILED', retryable: true })
    expect(result.stdout).not.toContain(subject.stateRoot)
    expectEnvelope(result)
  })
})
