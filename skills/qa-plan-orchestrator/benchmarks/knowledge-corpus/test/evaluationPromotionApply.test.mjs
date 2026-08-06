import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { commonDefinition } from './evaluationCaseDefinition.fixture.mjs'
import { definitionDigest } from '../lib/evaluationCaseDefinition.mjs'
import { stableStringify } from '../lib/suite.mjs'
import {
  createPromotionDecision,
  createPromotionPacket,
  decisionDigest,
  promotionDigest,
} from '../../../../../tools/knowledge-dashboard/lib/evaluationPromotionModel.mjs'

const execute = promisify(execFile)
const roots = []
const digestBytes = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const targetFor = suite => `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/${suite}-retrieval.json`

let subject
beforeAll(async () => { subject = await import('../lib/evaluationPromotionApply.mjs').catch(() => ({})) })
const prepare = input => subject.prepareEvaluationPromotionApply
  ? subject.prepareEvaluationPromotionApply(input)
  : Promise.reject(new Error('prepareEvaluationPromotionApply is not implemented'))
const classify = (...args) => subject.classifyEvaluationPromotionTargetDigest
  ? subject.classifyEvaluationPromotionTargetDigest(...args)
  : 'not-implemented'

const git = async (root, ...args) => (await execute('git', args, { cwd: root })).stdout.trim()
const definition = (caseId, query) => ({ ...commonDefinition(), case_id: caseId, query })
const replayJob = (draft, overrides = {}) => ({
  schema_version: 2,
  run_id: `eval-${draft.target_suite}-apply`,
  request_id: '11111111-1111-4111-8111-111111111111',
  definition_origin: 'draft',
  case_id: draft.case_id,
  draft_id: draft.draft_id,
  suite: draft.target_suite,
  definition_digest: draft.definition_digest,
  ...(draft.base_case_id ? { base_case_id: draft.base_case_id, base_case_digest: draft.base_case_digest } : {}),
  status: 'completed', retryable: false, percent: 100, progress: [],
  output_path: `/untrusted/evaluation/${`eval-${draft.target_suite}-apply`}`,
  retry_of: null, created_at: '2026-08-06T01:00:00.000Z',
  updated_at: '2026-08-06T01:01:00.000Z', ended_at: '2026-08-06T01:01:00.000Z',
  error: null, result_digest: `sha256:${'a'.repeat(64)}`, passed: true,
  case_count: 1, mutation_count: 0, network_attempts: 0,
  ...overrides,
})
const persistedDraft = ({ suite, base, proposed, kind = 'edit' }) => ({
  schema_version: 2, definition_schema_version: 1, draft_id: 'draft-apply', kind,
  case_id: proposed.case_id, target_suite: suite, definition: proposed,
  definition_digest: definitionDigest(proposed), enabled: false, application_state: 'not-enabled',
  completeness: 'complete', replay_eligibility: { eligible: true, refusal: null },
  actor: 'author', created_at: '2026-08-06T00:00:00.000Z',
  series_id: `${kind}:${suite}:${proposed.case_id}`,
  ...(kind === 'edit' ? { base_case_id: base.case_id, base_case_digest: definitionDigest(base) } : {}),
})

const saveRecords = async ({ stateRoot, draft, replay, decision = 'approved', mutatePacket }) => {
  const request = { request_id: '22222222-2222-4222-8222-222222222222', actor: 'author' }
  const rawPacket = createPromotionPacket({
    promotionId: 'promotion-apply', request, draft,
    replays: [replay], governed: draft.kind === 'edit'
      ? { definition: draft.base_case_id ? JSON.parse(JSON.stringify(mutatePacket?.base ?? {})) : null }
      : null,
    createdAt: '2026-08-06T02:00:00.000Z',
  })
  const current = draft.kind === 'edit'
    ? { ...rawPacket, definition_delta: { ...rawPacket.definition_delta, current: mutatePacket?.base } }
    : rawPacket
  let packet = current.promotion_digest === promotionDigest(current)
    ? current
    : { ...current, promotion_digest: promotionDigest(current) }
  if (mutatePacket?.apply) packet = mutatePacket.apply(packet)
  const decisionRecord = decision === null ? null : createPromotionDecision({
    packet,
    request: {
      request_id: '33333333-3333-4333-8333-333333333333', decision,
      reviewer: 'reviewer', reason: decision === 'approved' ? null : 'not approved',
    },
    decidedAt: '2026-08-06T03:00:00.000Z',
  })
  const paths = {
    promotion: join(stateRoot, 'evaluation-promotions/promotions/promotion-apply.json'),
    decision: join(stateRoot, 'evaluation-promotions/decisions/promotion-apply.jsonl'),
    draft: join(stateRoot, 'evaluation-drafts/draft-apply.json'),
    replay: join(stateRoot, `evaluation-replays/jobs/${replay.run_id}.json`),
  }
  await Promise.all(Object.values(paths).map(path => mkdir(dirname(path), { recursive: true })))
  await Promise.all([
    writeFile(paths.promotion, `${JSON.stringify(packet, null, 2)}\n`),
    writeFile(paths.draft, `${JSON.stringify(draft, null, 2)}\n`),
    writeFile(paths.replay, `${JSON.stringify(replay, null, 2)}\n`),
    ...(decisionRecord ? [writeFile(paths.decision, `${JSON.stringify(decisionRecord)}\n`)] : []),
  ])
  return { packet, decision: decisionRecord, paths }
}

const setup = async ({ suite = 'phase0', kind = 'edit', branch = 'feature/apply', decision = 'approved', mutatePacket } = {}) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'evaluation-promotion-apply-')))
  roots.push(root)
  const repoRoot = join(root, 'repo')
  const stateRoot = join(root, 'state')
  await mkdir(repoRoot)
  await execute('git', ['init', '-q', '-b', branch], { cwd: repoRoot })
  const base = definition(suite === 'phase0' ? 'P0-apply' : 'XF-apply', 'base query')
  const proposed = definition(base.case_id, 'promoted query')
  const draft = persistedDraft({ suite, base, proposed, kind })
  const replay = replayJob(draft)
  const targetFile = join(repoRoot, targetFor(suite))
  const other = definition(suite === 'phase0' ? 'P0-other' : 'XF-other', 'other query')
  const cases = kind === 'edit' ? [base, other] : [other]
  const originalBytes = stableStringify({ schema_version: 1, suite, cases })
  await mkdir(dirname(targetFile), { recursive: true })
  await Promise.all([
    writeFile(targetFile, originalBytes),
    writeFile(join(repoRoot, targetFor(suite === 'phase0' ? 'phase45' : 'phase0')), stableStringify({
      schema_version: 1, suite: suite === 'phase0' ? 'phase45' : 'phase0', cases: [],
    })),
  ])
  const records = await saveRecords({ stateRoot, draft, replay, decision, mutatePacket: { base, ...mutatePacket } })
  return { root, repoRoot, stateRoot, base, proposed, draft, replay, targetFile, originalBytes, ...records }
}

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('approved evaluation promotion apply preparation', () => {
  it('prepares an immutable repeatable replacement without changing any persisted or governed bytes', async () => {
    const fixture = await setup()
    const before = await Promise.all([fixture.targetFile, ...Object.values(fixture.paths)].map(path => readFile(path, 'utf8')))

    const first = await prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })
    const second = await prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })

    const expectedBytes = stableStringify({
      schema_version: 1, suite: 'phase0', cases: [fixture.proposed, definition('P0-other', 'other query')],
    })
    expect(first).toEqual(second)
    expect(first).toMatchObject({
      promotion_id: 'promotion-apply', branch: 'feature/apply', target_file: fixture.targetFile,
      target_relative_file: targetFor('phase0'), base_digest: digestBytes(fixture.originalBytes),
      original_digest: digestBytes(fixture.originalBytes),
      promoted_definition_digest: definitionDigest(fixture.proposed),
      resulting_bytes: expectedBytes, resulting_digest: digestBytes(expectedBytes), digest_state: 'safe-to-apply',
    })
    expect(Object.isFrozen(first)).toBe(true)
    expect(await Promise.all([fixture.targetFile, ...Object.values(fixture.paths)].map(path => readFile(path, 'utf8')))).toEqual(before)
  })

  it('rejects packet fields outside the exact persisted envelope even when its semantic digest still matches', async () => {
    const fixture = await setup()
    const packet = JSON.parse(await readFile(fixture.paths.promotion, 'utf8'))
    await writeFile(fixture.paths.promotion, `${JSON.stringify({
      ...packet, state_root: '/forged/state', repo_root: '/forged/repository',
    })}\n`)

    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/packet.*field|envelope|unknown/i)
  })

  it('rejects a digest-valid decision field outside the exact persisted envelope', async () => {
    const fixture = await setup()
    const storedDecision = JSON.parse(await readFile(fixture.paths.decision, 'utf8'))
    const { decision_digest: _decisionDigest, ...decisionPayload } = storedDecision
    const extendedDecision = { ...decisionPayload, unexpected: true }
    await writeFile(fixture.paths.decision, `${JSON.stringify({
      ...extendedDecision, decision_digest: decisionDigest(extendedDecision),
    })}\n`)
    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/decision.*field|envelope|unknown/i)
  })

  it('rejects a digest-valid definition-delta field outside the exact persisted envelope', async () => {
    const fixture = await setup()
    const storedPacket = JSON.parse(await readFile(fixture.paths.promotion, 'utf8'))
    const changedPacket = {
      ...storedPacket, definition_delta: { ...storedPacket.definition_delta, unexpected: true },
    }
    const reboundPacket = { ...changedPacket, promotion_digest: promotionDigest(changedPacket) }
    await writeFile(fixture.paths.promotion, `${JSON.stringify(reboundPacket)}\n`)
    const oldDecision = JSON.parse(await readFile(fixture.paths.decision, 'utf8'))
    const { decision_digest: _oldDigest, ...oldDecisionPayload } = oldDecision
    const reboundDecision = { ...oldDecisionPayload, promotion_digest: reboundPacket.promotion_digest }
    await writeFile(fixture.paths.decision, `${JSON.stringify({
      ...reboundDecision, decision_digest: decisionDigest(reboundDecision),
    })}\n`)
    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/delta.*field|envelope|unknown/i)
  })

  it('rejects a field outside the exact governed suite envelope', async () => {
    const fixture = await setup()
    const suite = JSON.parse(await readFile(fixture.targetFile, 'utf8'))
    await writeFile(fixture.targetFile, stableStringify({ ...suite, unexpected: true }))
    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/suite.*field|envelope|unknown|malformed/i)
  })

  it.each([
    ['unknown field', replay => ({ ...replay, unexpected: true })],
    ['missing required field', replay => {
      const { retryable: _retryable, ...missing } = replay
      return missing
    }],
  ])('fully validates a non-latest replay with an %s', async (_label, tamper) => {
    const fixture = await setup()
    const older = tamper(replayJob(fixture.draft, {
      run_id: 'eval-phase0-older', ended_at: '2026-08-06T00:30:00.000Z',
    }))
    const olderPath = join(fixture.stateRoot, 'evaluation-replays/jobs/eval-phase0-older.json')
    await writeFile(olderPath, `${JSON.stringify(older)}\n`)
    const packet = JSON.parse(await readFile(fixture.paths.promotion, 'utf8'))
    const withOlder = { ...packet, replay_ids: ['eval-phase0-apply', 'eval-phase0-older'] }
    const reboundPacket = { ...withOlder, promotion_digest: promotionDigest(withOlder) }
    await writeFile(fixture.paths.promotion, `${JSON.stringify(reboundPacket)}\n`)
    const decision = JSON.parse(await readFile(fixture.paths.decision, 'utf8'))
    const { decision_digest: _storedDigest, ...decisionPayload } = decision
    const reboundDecision = { ...decisionPayload, promotion_digest: reboundPacket.promotion_digest }
    await writeFile(fixture.paths.decision, `${JSON.stringify({
      ...reboundDecision, decision_digest: decisionDigest(reboundDecision),
    })}\n`)

    await expect(prepare({
      stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot,
    })).rejects.toThrow(/replay.*field|envelope|schema|invalid/i)
  })

  it.each([
    ['proposed', null, /approved/i],
    ['rejected', 'rejected', /approved/i],
  ])('fails closed for a %s promotion', async (_label, decision, message) => {
    const fixture = await setup({ decision })
    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toThrow(message)
  })

  it('fails closed for legacy-incomplete, forged, and mismatched persisted relationships', async () => {
    const legacy = await setup()
    await writeFile(legacy.paths.draft, `${JSON.stringify({ schema_version: 1, draft_id: 'draft-apply' })}\n`)
    await expect(prepare({ stateRoot: legacy.stateRoot, promotionId: 'promotion-apply', repoRoot: legacy.repoRoot }))
      .rejects.toThrow(/draft|legacy|schema/i)

    const forged = await setup()
    const packet = JSON.parse(await readFile(forged.paths.promotion, 'utf8'))
    await writeFile(forged.paths.promotion, `${JSON.stringify({ ...packet, case_id: 'P0-forged' })}\n`)
    await expect(prepare({ stateRoot: forged.stateRoot, promotionId: 'promotion-apply', repoRoot: forged.repoRoot }))
      .rejects.toThrow(/digest|identity|invalid/i)

    const redirected = await setup()
    const original = JSON.parse(await readFile(redirected.paths.promotion, 'utf8'))
    const renamed = { ...original, promotion_id: 'promotion-other' }
    await writeFile(redirected.paths.promotion, `${JSON.stringify({
      ...renamed, promotion_digest: promotionDigest(renamed),
    })}\n`)
    await expect(prepare({ stateRoot: redirected.stateRoot, promotionId: 'promotion-apply', repoRoot: redirected.repoRoot }))
      .rejects.toThrow(/filename|promotion.*id|source/i)

    const mismatched = await setup()
    const replay = JSON.parse(await readFile(mismatched.paths.replay, 'utf8'))
    await writeFile(mismatched.paths.replay, `${JSON.stringify({ ...replay, draft_id: 'draft-other' })}\n`)
    await expect(prepare({ stateRoot: mismatched.stateRoot, promotionId: 'promotion-apply', repoRoot: mismatched.repoRoot }))
      .rejects.toThrow(/replay|draft|identity/i)
  })

  it('rejects a digest-valid packet whose delta kind contradicts the exact persisted draft', async () => {
    const fixture = await setup({
      mutatePacket: {
        apply: packet => {
          const changed = { ...packet, definition_delta: { ...packet.definition_delta, kind: 'new' } }
          return { ...changed, promotion_digest: promotionDigest(changed) }
        },
      },
    })

    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
  })

  it.each([
    ['draft', packet => ({ ...packet, draft_id: '../escaped-draft' })],
    ['replay', packet => ({ ...packet, replay_ids: ['../escaped-replay'] })],
  ])('rejects an embedded slash-bearing %s ID before reading a derived path', async (label, mutate) => {
    const fixture = await setup({
      mutatePacket: {
        apply: packet => {
          const changed = mutate(packet)
          return { ...changed, promotion_digest: promotionDigest(changed) }
        },
      },
    })

    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toThrow(new RegExp(`${label}.*id.*invalid`, 'i'))
  })

  it('rejects negative replay evidence counters as malformed persisted evidence', async () => {
    const fixture = await setup()
    const replay = JSON.parse(await readFile(fixture.paths.replay, 'utf8'))
    await writeFile(fixture.paths.replay, `${JSON.stringify({ ...replay, mutation_count: -1 })}\n`)

    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toThrow(/replay.*promoted draft revision/i)
  })

  it.each(['../promotion-apply', '/tmp/promotion-apply', 'nested/promotion', 'nested\\promotion', '', '.'])
    ('rejects an unsafe opaque promotion ID %j before path resolution', async promotionId => {
      const fixture = await setup()
      await expect(prepare({ stateRoot: fixture.stateRoot, promotionId, repoRoot: fixture.repoRoot }))
        .rejects.toThrow(/promotion.*id|unsafe|invalid/i)
    })

  it('rejects unknown and symlinked promotion records', async () => {
    const unknown = await setup()
    await expect(prepare({ stateRoot: unknown.stateRoot, promotionId: 'promotion-unknown', repoRoot: unknown.repoRoot }))
      .rejects.toThrow(/unknown|missing|promotion/i)

    const escaped = await setup()
    const outside = join(escaped.root, 'outside.json')
    await writeFile(outside, await readFile(escaped.paths.promotion))
    await unlink(escaped.paths.promotion)
    await symlink(outside, escaped.paths.promotion)
    await expect(prepare({ stateRoot: escaped.stateRoot, promotionId: 'promotion-apply', repoRoot: escaped.repoRoot }))
      .rejects.toThrow(/symbolic|symlink|regular|unsafe/i)
  })

  it('maps only phase0 and phase45 to their exact governed files', async () => {
    for (const suite of ['phase0', 'phase45']) {
      const fixture = await setup({ suite })
      const prepared = await prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
      expect(prepared.target_file).toBe(join(fixture.repoRoot, targetFor(suite)))
    }

    for (const suite of ['golden', 'all', 'retrieval-all', 'unknown']) {
      const fixture = await setup()
      const packet = JSON.parse(await readFile(fixture.paths.promotion, 'utf8'))
      const changed = { ...packet, target_suite: suite }
      await writeFile(fixture.paths.promotion, `${JSON.stringify({ ...changed, promotion_digest: promotionDigest(changed) })}\n`)
      await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
        .rejects.toThrow(/suite|target|unsupported/i)
    }
  })

  it('appends a new case deterministically without changing existing semantic order', async () => {
    const inserted = await setup({ kind: 'new' })
    await writeFile(inserted.targetFile, stableStringify({
      schema_version: 1, suite: 'phase0', cases: [
        definition('P0-zulu', 'zulu query'), definition('P0-alpha', 'alpha query'),
      ],
    }))
    const prepared = await prepare({ stateRoot: inserted.stateRoot, promotionId: 'promotion-apply', repoRoot: inserted.repoRoot })
    expect(JSON.parse(prepared.resulting_bytes).cases.map(item => item.case_id))
      .toEqual(['P0-zulu', 'P0-alpha', 'P0-apply'])
  })

  it('rejects stale bases and new-case collisions', async () => {
    const stale = await setup()
    const document = JSON.parse(await readFile(stale.targetFile, 'utf8'))
    document.cases[0] = definition(stale.base.case_id, 'changed after approval')
    await writeFile(stale.targetFile, stableStringify(document))
    await expect(prepare({ stateRoot: stale.stateRoot, promotionId: 'promotion-apply', repoRoot: stale.repoRoot }))
      .rejects.toMatchObject({ code: 'GOVERNED_BASE_STALE' })

    const collision = await setup({ kind: 'new' })
    const collided = JSON.parse(await readFile(collision.targetFile, 'utf8'))
    collided.cases.push(definition(collision.proposed.case_id, 'unrelated collision'))
    await writeFile(collision.targetFile, stableStringify(collided))
    await expect(prepare({ stateRoot: collision.stateRoot, promotionId: 'promotion-apply', repoRoot: collision.repoRoot }))
      .rejects.toMatchObject({ code: 'NEW_CASE_ID_COLLISION' })
  })

  it.each(['main', 'master', 'm2021', 'm2608'])('rejects protected branch %s', async branch => {
    const fixture = await setup({ branch })
    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })
  })

  it('rejects detached, non-Git, nested-root, symlink-root, and symlink-target inputs', async () => {
    const detached = await setup()
    await writeFile(join(detached.repoRoot, 'tracked'), 'tracked\n')
    await git(detached.repoRoot, 'add', 'tracked')
    await git(detached.repoRoot, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'initial')
    await git(detached.repoRoot, 'checkout', '--detach', '-q')
    await expect(prepare({ stateRoot: detached.stateRoot, promotionId: 'promotion-apply', repoRoot: detached.repoRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const nonGit = await setup()
    await expect(prepare({ stateRoot: nonGit.stateRoot, promotionId: 'promotion-apply', repoRoot: nonGit.root }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const bare = await setup()
    const bareRoot = join(bare.root, 'bare.git')
    await execute('git', ['init', '-q', '--bare', bareRoot])
    await expect(prepare({ stateRoot: bare.stateRoot, promotionId: 'promotion-apply', repoRoot: bareRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const nested = await setup()
    await expect(prepare({ stateRoot: nested.stateRoot, promotionId: 'promotion-apply', repoRoot: dirname(nested.targetFile) }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const linkedRoot = await setup()
    const alias = join(linkedRoot.root, 'repo-link')
    await symlink(linkedRoot.repoRoot, alias)
    await expect(prepare({ stateRoot: linkedRoot.stateRoot, promotionId: 'promotion-apply', repoRoot: alias }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const linkedAncestor = await setup()
    const aliasParent = join(linkedAncestor.root, 'ancestor-link')
    await symlink(linkedAncestor.root, aliasParent)
    await expect(prepare({
      stateRoot: linkedAncestor.stateRoot,
      promotionId: 'promotion-apply',
      repoRoot: join(aliasParent, 'repo'),
    })).rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const linkedTarget = await setup()
    const outside = join(linkedTarget.root, 'outside-suite.json')
    await writeFile(outside, linkedTarget.originalBytes)
    await unlink(linkedTarget.targetFile)
    await symlink(outside, linkedTarget.targetFile)
    await expect(prepare({ stateRoot: linkedTarget.stateRoot, promotionId: 'promotion-apply', repoRoot: linkedTarget.repoRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })

    const escapedParent = await setup()
    const casesRoot = dirname(escapedParent.targetFile)
    const outsideCases = join(escapedParent.root, 'outside-cases')
    await mkdir(outsideCases)
    await Promise.all(['phase0', 'phase45'].map(suite => writeFile(
      join(outsideCases, `${suite}-retrieval.json`),
      suite === 'phase0' ? escapedParent.originalBytes : stableStringify({ schema_version: 1, suite, cases: [] }),
    )))
    await rm(casesRoot, { recursive: true })
    await symlink(outsideCases, casesRoot)
    await expect(prepare({ stateRoot: escapedParent.stateRoot, promotionId: 'promotion-apply', repoRoot: escapedParent.repoRoot }))
      .rejects.toMatchObject({ code: 'APPLY_TARGET_UNSAFE' })
  })

  it('classifies base, resulting, and third target digests without mutating the prepared value', async () => {
    const fixture = await setup()
    const prepared = await prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot })
    const snapshot = structuredClone(prepared)

    expect(classify(prepared.base_digest, prepared)).toBe('safe-to-apply')
    expect(classify(prepared.resulting_digest, prepared)).toBe('already-applied')
    expect(() => classify(`sha256:${'f'.repeat(64)}`, prepared)).toThrowError(expect.objectContaining({ code: 'APPLY_WRITE_CONFLICT' }))
    expect(prepared).toEqual(snapshot)
  })

  it('rejects a recomputed decision digest when the approval no longer binds to the packet digest', async () => {
    const fixture = await setup()
    const decision = JSON.parse(await readFile(fixture.paths.decision, 'utf8'))
    const changed = { ...decision, promotion_digest: `sha256:${'f'.repeat(64)}` }
    await writeFile(fixture.paths.decision, `${JSON.stringify({ ...changed, decision_digest: decisionDigest(changed) })}\n`)

    await expect(prepare({ stateRoot: fixture.stateRoot, promotionId: 'promotion-apply', repoRoot: fixture.repoRoot }))
      .rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
  })
})
