import { randomUUID } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import {
  createPromotionDecision, decisionDigest,
  promotionDigest,
  promotionSemanticProjection,
} from '../lib/evaluationPromotionModel.mjs'
import { validatePromotionPacket } from '../lib/evaluationPromotionValidation.mjs'
import { validatePersistedPromotion } from '../lib/evaluationPromotionSchemas.mjs'
import { createEvaluationPromotionStore } from '../lib/evaluationPromotionStore.mjs'
import { createEvaluationPromotionApplyAttempt } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationPromotionApplyAttempt.mjs'

const roots = []
const digest = character => `sha256:${character.repeat(64)}`
const baseDefinition = Object.freeze({ case_id: 'P0-promotion', query: 'governed query' })
const proposedDefinition = Object.freeze({ ...baseDefinition, query: 'proposed query' })
const baseDigest = definitionDigest(baseDefinition)
const proposedDigest = definitionDigest(proposedDefinition)
const draft = Object.freeze({
  schema_version: 2,
  draft_id: 'draft-promotion',
  kind: 'edit',
  case_id: baseDefinition.case_id,
  base_case_id: baseDefinition.case_id,
  base_case_digest: baseDigest,
  target_suite: 'phase0',
  definition: proposedDefinition,
  definition_digest: proposedDigest,
  actor: 'draft-author',
  is_latest: true,
})
const governed = Object.freeze({
  case_id: baseDefinition.case_id,
  suite: 'phase0',
  definition: baseDefinition,
  definition_digest: baseDigest,
})
const replay = (overrides = {}) => Object.freeze({
  run_id: 'eval-phase0-promotion',
  request_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  definition_origin: 'draft',
  case_id: draft.case_id,
  draft_id: draft.draft_id,
  suite: draft.target_suite,
  definition_digest: draft.definition_digest,
  base_case_id: draft.base_case_id,
  base_case_digest: draft.base_case_digest,
  retry_of: null,
  status: 'completed',
  passed: true,
  result_digest: `sha256:${'a'.repeat(64)}`,
  case_count: 1,
  mutation_count: 0,
  network_attempts: 0,
  ended_at: '2026-08-06T01:00:00.000Z',
  ...overrides,
})
const replayForDraft = (record, overrides = {}) => replay({
  case_id: record.case_id,
  draft_id: record.draft_id,
  suite: record.target_suite,
  definition_digest: record.definition_digest,
  base_case_id: record.base_case_id ?? null,
  base_case_digest: record.base_case_digest ?? null,
  ...overrides,
})

const setup = async ({ draftRecord = draft, cases = [governed], jobs = [replay()], options = {} } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'evaluation-promotion-'))
  roots.push(root)
  const store = await createEvaluationPromotionStore({
    stateRoot: join(root, 'state'),
    drafts: { get: async () => draftRecord },
    catalog: { list: async () => ({ cases }) },
    replays: { list: async () => jobs },
    identity: () => 'promotion-001',
    now: () => '2026-08-06T02:00:00.000Z',
    ...options,
  })
  return { root, store }
}

const secondDefinition = Object.freeze({ ...proposedDefinition, case_id: 'P0-promotion-second', query: 'second proposal' })
const secondDraft = Object.freeze({
  ...draft,
  draft_id: 'draft-promotion-second',
  kind: 'new',
  case_id: secondDefinition.case_id,
  base_case_id: undefined,
  base_case_digest: undefined,
  definition: secondDefinition,
  definition_digest: definitionDigest(secondDefinition),
})

const setupPair = async (options = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'evaluation-promotion-pair-'))
  roots.push(root)
  const drafts = new Map([[draft.draft_id, draft], [secondDraft.draft_id, secondDraft]])
  const jobs = [
    replay(),
    replayForDraft(secondDraft, { run_id: 'eval-phase0-promotion-second' }),
  ]
  const ids = ['promotion-a', 'promotion-b']
  const store = await createEvaluationPromotionStore({
    stateRoot: join(root, 'state'),
    drafts: { get: async draftId => drafts.get(draftId) },
    catalog: { list: async () => ({ cases: [governed] }) },
    replays: { list: async () => jobs },
    identity: () => ids.shift(),
    now: () => '2026-08-06T02:00:00.000Z',
    ...options,
  })
  return { root, store }
}

const redirectPromotionPacket = async (root, promotionId, embeddedPromotionId) => {
  const path = join(root, 'state', 'evaluation-promotions', 'promotions', `${promotionId}.json`)
  const packet = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, `${JSON.stringify({ ...packet, promotion_id: embeddedPromotionId })}\n`)
}

const targetRelativeFile = 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase0-retrieval.json'
const appendAttempt = async (root, promotion, phases = ['prepared', 'worktree-written', 'complete'], overrides = {}) => {
  const canonicalRoot = await realpath(root)
  const canonicalTargetRoot = join(canonicalRoot, 'feature-worktree')
  const prepared = {
    promotion_id: promotion.promotion_id, promotion_digest: promotion.promotion_digest,
    canonical_target_root: canonicalTargetRoot, branch: 'feature/reconcile-dashboard',
    target_file: join(canonicalTargetRoot, targetRelativeFile),
    base_digest: digest('4'), original_digest: digest('4'), resulting_digest: digest('5'),
    resulting_definition_digest: promotion.definition_digest,
    ...overrides,
  }
  const attempt = await createEvaluationPromotionApplyAttempt({ stateRoot: join(canonicalRoot, 'state'), prepared }, {
    now: () => '2026-08-06T04:00:00.000Z',
  })
  const lease = { assertOwned: async () => {} }
  for (const phase of phases) await attempt.append(phase, lease)
  return { attempt, prepared }
}

const approvePromotion = async store => {
  const created = await store.create(draft.draft_id, { request_id: randomUUID(), actor: 'promotion-author' })
  return (await store.decide(
    created.promotion.promotion_id, {
      request_id: randomUUID(), decision: 'approved', reviewer: 'promotion-reviewer',
      expected_promotion_digest: created.promotion.promotion_digest,
    },
  )).promotion
}

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('evaluation promotion semantic digest', () => {
  const semanticPacket = Object.freeze({
    schema_version: 1,
    promotion_id: 'promotion-transport-a',
    request_id: '11111111-1111-4111-8111-111111111111',
    draft_id: draft.draft_id,
    case_id: draft.case_id,
    definition_digest: draft.definition_digest,
    base_case_id: draft.base_case_id,
    base_case_digest: draft.base_case_digest,
    target_suite: draft.target_suite,
    replay_ids: ['eval-phase0-a', 'eval-phase0-b'],
    latest_replay: {
      run_id: 'eval-phase0-b', request_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      definition_origin: 'draft', case_id: draft.case_id, draft_id: draft.draft_id,
      suite: draft.target_suite, definition_digest: draft.definition_digest,
      base_case_id: draft.base_case_id, base_case_digest: draft.base_case_digest,
      retry_of: null, status: 'completed', passed: true,
      result_digest: `sha256:${'a'.repeat(64)}`, ended_at: '2026-08-06T01:00:00.000Z',
      case_count: 1, mutation_count: 0, network_attempts: 0,
    },
    definition_delta: { kind: 'edit', current: baseDefinition, proposed: proposedDefinition },
    actor: 'author-a',
    created_at: '2026-08-06T02:00:00.000Z',
  })

  it('binds the complete latest replay snapshot while excluding transport metadata', () => {
    const transportVariant = {
      ...semanticPacket,
      promotion_id: 'promotion-transport-b',
      request_id: '22222222-2222-4222-8222-222222222222',
      actor: 'author-b',
      created_at: '2026-08-06T03:00:00.000Z',
    }

    expect(promotionSemanticProjection(semanticPacket)).toEqual({
      draft_id: draft.draft_id,
      definition_digest: draft.definition_digest,
      base_case_id: draft.base_case_id,
      base_case_digest: draft.base_case_digest,
      target_suite: draft.target_suite,
      replay_ids: semanticPacket.replay_ids,
      latest_replay: semanticPacket.latest_replay,
      definition_delta: semanticPacket.definition_delta,
    })
    expect(promotionDigest(transportVariant)).toBe(promotionDigest(semanticPacket))
    expect(promotionDigest({
      ...semanticPacket,
      latest_replay: { ...semanticPacket.latest_replay, passed: false },
    })).not.toBe(promotionDigest(semanticPacket))
  })

  it.each([
    ['draft ID', packet => ({ ...packet, draft_id: 'draft-other' })],
    ['definition digest', packet => ({ ...packet, definition_digest: `sha256:${'c'.repeat(64)}` })],
    ['base case ID', packet => ({ ...packet, base_case_id: 'P0-other' })],
    ['base digest', packet => ({ ...packet, base_case_digest: `sha256:${'d'.repeat(64)}` })],
    ['target suite', packet => ({ ...packet, target_suite: 'phase45' })],
    ['replay IDs', packet => ({ ...packet, replay_ids: [...packet.replay_ids, 'eval-phase0-c'] })],
    ['definition delta', packet => ({
      ...packet,
      definition_delta: { ...packet.definition_delta, proposed: { ...proposedDefinition, query: 'semantic change' } },
    })],
  ])('changes when the semantic %s changes', (_label, mutate) => {
    expect(promotionDigest(mutate(semanticPacket))).not.toBe(promotionDigest(semanticPacket))
  })

  it('validates changed transport metadata against the semantic digest', () => {
    const promotion_digest = promotionDigest(semanticPacket)
    const variant = {
      ...semanticPacket,
      promotion_id: 'promotion-transport-c',
      request_id: '33333333-3333-4333-8333-333333333333',
      actor: 'author-c',
      created_at: '2026-08-06T05:00:00.000Z',
      promotion_digest,
    }

    expect(validatePromotionPacket(variant)).toBe(variant)
  })

  it('rejects recomputed packet digests whose replay identity does not bind to the promotion', () => {
    const changed = {
      ...semanticPacket,
      latest_replay: { ...semanticPacket.latest_replay, draft_id: 'draft-other' },
    }
    const packet = { ...changed, promotion_digest: promotionDigest(changed) }

    expect(() => validatePromotionPacket(packet)).toThrow(/replay evidence.*identity/i)
  })

  it('rejects a recomputed digest whose replay run ID contradicts its trusted suite', () => {
    const runId = 'eval-phase45-cross-suite'
    const changed = {
      ...semanticPacket,
      replay_ids: ['eval-phase0-a', runId],
      latest_replay: { ...semanticPacket.latest_replay, run_id: runId },
    }
    const packet = { ...changed, promotion_digest: promotionDigest(changed) }

    expect(() => validatePromotionPacket(packet)).toThrow(/replay evidence.*identity/i)
  })

  it.each([
    ['missing request ID', replay => {
      const { request_id: _requestId, ...rest } = replay
      return rest
    }],
    ['unexpected field', replay => ({ ...replay, injected: true })],
    ['invalid run ID', replay => ({ ...replay, run_id: '../escape' })],
    ['invalid request ID', replay => ({ ...replay, request_id: 'not-a-uuid' })],
    ['non-completed status', replay => ({ ...replay, status: 'failed' })],
    ['non-boolean pass result', replay => ({ ...replay, passed: 'true' })],
    ['invalid result digest', replay => ({ ...replay, result_digest: 'sha256:nope' })],
    ['invalid case count', replay => ({ ...replay, case_count: 2 })],
    ['invalid mutation count', replay => ({ ...replay, mutation_count: -1 })],
    ['invalid network-attempt count', replay => ({ ...replay, network_attempts: -1 })],
    ['missing end time', replay => ({ ...replay, ended_at: '' })],
    ['invalid retry identity', replay => ({ ...replay, retry_of: '../escape' })],
  ])('rejects a recomputed digest with %s in the complete replay snapshot', (_label, mutate) => {
    const changed = { ...semanticPacket, latest_replay: mutate(semanticPacket.latest_replay) }
    const packet = { ...changed, promotion_digest: promotionDigest(changed) }

    expect(() => validatePromotionPacket(packet)).toThrow(/replay evidence/i)
  })
})

describe('historical evaluation promotion profiles', () => {
  const profiles = [
    ['v1-full-packet.json', 'v1-full-packet'],
    ['v1-semantic-compact.json', 'v1-semantic-compact'],
    ['v1-semantic-expanded.json', 'v1-semantic-expanded'],
  ]

  it.each(profiles)('validates %s without changing its fixture bytes', async (filename, evidenceSchema) => {
    const path = join(import.meta.dirname, 'fixtures', 'evaluation-promotions', filename)
    const before = await readFile(path, 'utf8')
    const packet = JSON.parse(before)

    expect(validatePersistedPromotion(packet, packet.promotion_id)).toMatchObject({
      packet,
      evidence_schema: evidenceSchema,
      compatibility: 'legacy-valid',
    })
    expect(await readFile(path, 'utf8')).toBe(before)
  })

  it.each(profiles)('rejects a tampered %s', async filename => {
    const packet = JSON.parse(await readFile(join(
      import.meta.dirname, 'fixtures', 'evaluation-promotions', filename,
    ), 'utf8'))
    const tampered = {
      ...packet,
      definition_delta: {
        ...packet.definition_delta,
        proposed: { ...packet.definition_delta.proposed, query: 'tampered query' },
      },
    }

    expect(() => validatePersistedPromotion(tampered, packet.promotion_id)).toThrow(/known schema profile/i)
  })

  it('lists valid siblings while reporting an invalid persisted record', async () => {
    const { root, store } = await setup()
    const fixturesRoot = join(import.meta.dirname, 'fixtures', 'evaluation-promotions')
    const promotionsRoot = join(root, 'state', 'evaluation-promotions', 'promotions')
    const full = JSON.parse(await readFile(join(fixturesRoot, 'v1-full-packet.json'), 'utf8'))
    const compact = JSON.parse(await readFile(join(fixturesRoot, 'v1-semantic-compact.json'), 'utf8'))
    const broken = { ...full, promotion_id: undefined }
    await Promise.all([
      writeFile(join(promotionsRoot, 'historical-full.json'), JSON.stringify(full)),
      writeFile(join(promotionsRoot, 'historical-compact.json'), JSON.stringify(compact)),
      writeFile(join(promotionsRoot, 'broken-record.json'), JSON.stringify(broken)),
    ])

    await expect(store.listResult()).resolves.toMatchObject({
      promotions: [
        { promotion_id: 'historical-compact', evidence_schema: 'v1-semantic-compact' },
        { promotion_id: 'historical-full', evidence_schema: 'v1-full-packet' },
      ],
      diagnostics: [{
        promotion_id: null,
        source_id: 'broken-record',
        code: 'INVALID_PERSISTED_PROMOTION',
      }],
    })
  })

  it('lists a valid historical sibling when a tampered packet owns a prepared attempt', async () => {
    const { root, store } = await setup()
    const fixturesRoot = join(import.meta.dirname, 'fixtures', 'evaluation-promotions')
    const promotionsRoot = join(root, 'state', 'evaluation-promotions', 'promotions')
    const decisionsRoot = join(root, 'state', 'evaluation-promotions', 'decisions')
    const full = JSON.parse(await readFile(join(fixturesRoot, 'v1-full-packet.json'), 'utf8'))
    const compact = JSON.parse(await readFile(join(fixturesRoot, 'v1-semantic-compact.json'), 'utf8'))
    const decision = createPromotionDecision({
      packet: full,
      request: {
        request_id: '44444444-4444-4444-8444-444444444444', decision: 'approved',
        reviewer: 'historical-reviewer', reason: null,
      },
      decidedAt: '2026-08-06T04:00:00.000Z',
    })
    await Promise.all([
      writeFile(join(promotionsRoot, 'historical-full.json'), JSON.stringify(full)),
      writeFile(join(promotionsRoot, 'historical-compact.json'), JSON.stringify(compact)),
      writeFile(join(decisionsRoot, 'historical-full.jsonl'), `${JSON.stringify(decision)}\n`),
    ])
    const { attempt } = await appendAttempt(root, full, ['prepared'])
    const tampered = {
      ...full,
      definition_delta: {
        ...full.definition_delta,
        proposed: { ...full.definition_delta.proposed, query: 'tampered historical query' },
      },
    }
    await writeFile(join(promotionsRoot, 'historical-full.json'), JSON.stringify(tampered))

    await expect(store.listResult()).resolves.toEqual({
      promotions: [expect.objectContaining({
        promotion_id: 'historical-compact', evidence_schema: 'v1-semantic-compact',
        application_state: 'not-enabled', apply_attempt: null,
      })],
      diagnostics: [
        expect.objectContaining({
          promotion_id: 'historical-full', source_id: 'historical-full',
          code: 'INVALID_PERSISTED_PROMOTION',
        }),
        expect.objectContaining({
          promotion_id: 'historical-full', source_id: attempt.identity.attempt_id,
          code: 'INVALID_PERSISTED_APPLY_ATTEMPT',
        }),
      ],
    })
  })

  it('reports a prepared attempt whose promotion packet is missing', async () => {
    const { root, store } = await setup()
    const orphan = {
      promotion_id: 'missing-historical', promotion_digest: digest('7'),
      definition_digest: proposedDigest,
    }
    const { attempt } = await appendAttempt(root, orphan, ['prepared'])

    await expect(store.listResult()).resolves.toEqual({
      promotions: [],
      diagnostics: [expect.objectContaining({
        promotion_id: 'missing-historical', source_id: attempt.identity.attempt_id,
        code: 'INVALID_PERSISTED_APPLY_ATTEMPT',
      })],
    })
  })

  it('lists valid promotion siblings when an owned attempt has a mismatched digest', async () => {
    const { root, store } = await setup()
    const fixturesRoot = join(import.meta.dirname, 'fixtures', 'evaluation-promotions')
    const promotionsRoot = join(root, 'state', 'evaluation-promotions', 'promotions')
    const full = JSON.parse(await readFile(join(fixturesRoot, 'v1-full-packet.json'), 'utf8'))
    const compact = JSON.parse(await readFile(join(fixturesRoot, 'v1-semantic-compact.json'), 'utf8'))
    await Promise.all([
      writeFile(join(promotionsRoot, 'historical-full.json'), JSON.stringify(full)),
      writeFile(join(promotionsRoot, 'historical-compact.json'), JSON.stringify(compact)),
    ])
    const { attempt } = await appendAttempt(root, full, ['prepared'], { promotion_digest: digest('9') })

    await expect(store.listResult()).resolves.toMatchObject({
      promotions: [
        { promotion_id: 'historical-compact', apply_attempt: null },
        { promotion_id: 'historical-full', apply_attempt: null },
      ],
      diagnostics: [expect.objectContaining({
        promotion_id: 'historical-full', source_id: attempt.identity.attempt_id,
        code: 'INVALID_PERSISTED_APPLY_ATTEMPT', message: expect.stringMatching(/does not bind/i),
      })],
    })
  })

  it('fails closed on tampered expanded v1 evidence during reads and recovery', async () => {
    const { root, store } = await setup()
    const fixturesRoot = join(import.meta.dirname, 'fixtures', 'evaluation-promotions')
    const packet = JSON.parse(await readFile(join(fixturesRoot, 'v1-semantic-expanded.json'), 'utf8'))
    const changed = { ...packet, injected: true }
    const tampered = { ...changed, promotion_digest: promotionDigest(changed) }
    const path = join(root, 'state', 'evaluation-promotions', 'promotions', `${packet.promotion_id}.json`)
    await writeFile(path, JSON.stringify(tampered))

    await expect(store.get(packet.promotion_id)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
    })
    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })
})

describe('evaluation promotion eligibility', () => {
  it('rejects a superseded draft at proposal time', async () => {
    const { store } = await setup({ draftRecord: { ...draft, is_latest: false } })

    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })).rejects.toMatchObject({
      code: 'DRAFT_SUPERSESSION_STALE', statusCode: 409,
      details: { draft_id: draft.draft_id },
    })
    expect(await store.list()).toEqual([])
  })

  it('requires a completed draft replay with the trusted suite and definition digest', async () => {
    const { store } = await setup({ jobs: [
      replay({ status: 'failed' }),
      replay({ run_id: 'wrong-suite', suite: 'phase45' }),
      replay({ run_id: 'wrong-digest', definition_digest: definitionDigest(baseDefinition) }),
      replay({ run_id: 'governed-origin', definition_origin: 'governed' }),
    ] })

    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })).rejects.toMatchObject({
      code: 'DRAFT_REPLAY_REQUIRED', statusCode: 409, retryable: false,
      details: { draft_id: draft.draft_id, suite: 'phase0', definition_digest: proposedDigest },
    })
    expect(await store.list()).toEqual([])
  })

  it('rejects a completed replay from another draft revision with the same suite and digest', async () => {
    const { store } = await setup({ jobs: [replay({ draft_id: 'draft-predecessor' })] })

    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })).rejects.toMatchObject({
      code: 'DRAFT_REPLAY_REQUIRED', statusCode: 409,
      details: { draft_id: draft.draft_id, suite: 'phase0', definition_digest: proposedDigest },
    })
    expect(await store.list()).toEqual([])
  })

  it.each([true, false])('accepts a completed matching replay when passed is %s', async passed => {
    const { store } = await setup({ jobs: [replay({ passed })] })

    const result = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })

    expect(result).toMatchObject({
      disposition: 'created',
      promotion: {
        promotion_id: 'promotion-001', draft_id: draft.draft_id,
        target_suite: 'phase0', definition_digest: proposedDigest,
        replay_ids: ['eval-phase0-promotion'], latest_replay: {
          run_id: 'eval-phase0-promotion', request_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          definition_origin: 'draft', case_id: draft.case_id, draft_id: draft.draft_id,
          suite: 'phase0', definition_digest: proposedDigest,
          base_case_id: draft.base_case_id, base_case_digest: draft.base_case_digest,
          retry_of: null, status: 'completed', passed,
          result_digest: `sha256:${'a'.repeat(64)}`, ended_at: '2026-08-06T01:00:00.000Z',
          case_count: 1, mutation_count: 0, network_attempts: 0,
        },
        status: 'proposed', application_state: 'not-enabled',
      },
    })
  })

  it('rejects a stale draft digest before writing a promotion', async () => {
    const { store } = await setup({ draftRecord: {
      ...draft, definition: { ...draft.definition, query: 'changed without a new digest' },
    } })

    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })).rejects.toMatchObject({
      code: 'DRAFT_DIGEST_STALE', statusCode: 409,
      details: { draft_id: draft.draft_id, expected_digest: proposedDigest },
    })
    expect(await store.list()).toEqual([])
  })

  it('rejects a draft whose canonical digest changes while waiting for its definition claim', async () => {
    const changedDefinition = { ...draft.definition, query: 'changed while acquiring claim' }
    const changedDraft = {
      ...draft, definition: changedDefinition, definition_digest: definitionDigest(changedDefinition),
    }
    let reads = 0
    const { store } = await setup({ options: {
      drafts: { get: async () => reads++ === 0 ? draft : changedDraft },
    } })

    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })).rejects.toMatchObject({
      code: 'DRAFT_DIGEST_STALE', statusCode: 409,
      details: {
        draft_id: draft.draft_id,
        expected_digest: draft.definition_digest,
        current_digest: changedDraft.definition_digest,
      },
    })
  })

  it('rejects a changed governed edit base at proposal time', async () => {
    const changed = { ...governed, definition: { ...baseDefinition, query: 'changed governed query' } }
    changed.definition_digest = definitionDigest(changed.definition)
    const { store } = await setup({ cases: [changed] })

    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })).rejects.toMatchObject({
      code: 'GOVERNED_BASE_STALE', statusCode: 409,
      details: {
        case_id: draft.base_case_id,
        expected_digest: draft.base_case_digest,
        current_digest: changed.definition_digest,
      },
    })
  })

  it('rejects a new-case ID collision in either governed suite at proposal time', async () => {
    const definition = { ...proposedDefinition, case_id: 'P0-new-promotion' }
    const newDraft = {
      ...draft, kind: 'new', case_id: definition.case_id,
      definition, definition_digest: definitionDigest(definition),
      base_case_id: undefined, base_case_digest: undefined,
    }
    const collision = { ...governed, case_id: definition.case_id, suite: 'phase45' }
    const { store } = await setup({
      draftRecord: newDraft,
      cases: [collision],
      jobs: [replayForDraft(newDraft)],
    })

    await expect(store.create(newDraft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })).rejects.toMatchObject({
      code: 'NEW_CASE_ID_COLLISION', statusCode: 409,
      details: { case_id: newDraft.case_id },
    })
  })
})

describe('evaluation promotion proposal claims and requests', () => {
  it('returns an existing promotion for the same UUID/effect and conflicts on a changed effect', async () => {
    const { store } = await setup()
    const body = { request_id: randomUUID(), actor: 'promotion-author' }
    const created = await store.create(draft.draft_id, body)

    await expect(store.create(draft.draft_id, body)).resolves.toMatchObject({
      disposition: 'existing', promotion: { promotion_id: created.promotion.promotion_id },
    })
    await expect(store.create(draft.draft_id, { ...body, actor: 'different-author' }))
      .rejects.toMatchObject({
        code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409,
        details: { request_id: body.request_id },
      })
    expect(await store.list()).toHaveLength(1)
  })

  it('allows only one effective promotion per trusted suite and definition digest', async () => {
    const { store } = await setup()
    const created = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })

    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'second-author',
    })).rejects.toMatchObject({
      code: 'PROMOTION_ALREADY_EXISTS', statusCode: 409,
      details: { promotion_id: created.promotion.promotion_id, suite: 'phase0', definition_digest: proposedDigest },
    })
    expect(await store.list()).toHaveLength(1)
  })

  it('serializes simultaneous proposals so exactly one request wins', async () => {
    let next = 0
    const { store } = await setup({ options: { identity: () => `promotion-race-${++next}` } })
    const results = await Promise.allSettled([
      store.create(draft.draft_id, { request_id: randomUUID(), actor: 'author-a' }),
      store.create(draft.draft_id, { request_id: randomUUID(), actor: 'author-b' }),
    ])

    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toEqual([
      expect.objectContaining({ reason: expect.objectContaining({ code: 'PROMOTION_ALREADY_EXISTS' }) }),
    ])
    expect(await store.list()).toHaveLength(1)
  })

  it('validates exact proposal fields and UUIDs before durable effects', async () => {
    const { store } = await setup()
    await expect(store.create(draft.draft_id, { request_id: 'not-a-uuid', actor: 'author' }))
      .rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT', statusCode: 400 })
    await expect(store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'author', definition: proposedDefinition,
    })).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT', statusCode: 400 })
    expect(await store.list()).toEqual([])
  })

  it('repairs Activity after a durable packet without creating another promotion', async () => {
    let failOnce = true
    const activity = []
    const { store } = await setup({ options: {
      persistActivity: async effect => {
        activity.push(effect)
        if (failOnce) { failOnce = false; throw new Error('injected Activity failure') }
        return effect
      },
    } })
    const body = { request_id: randomUUID(), actor: 'promotion-author' }

    await expect(store.create(draft.draft_id, body))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    await expect(store.create(draft.draft_id, body)).resolves.toMatchObject({
      disposition: 'existing', promotion: { promotion_id: 'promotion-001' },
    })
    expect(activity).toHaveLength(2)
    expect(activity[1]).toEqual(activity[0])
    expect(await store.list()).toHaveLength(1)
  })

  it('recovers a post-packet request-journal gap only for the packet canonical effect', async () => {
    let failOnce = true
    const { root, store } = await setup({ options: {
      afterPromotionPersisted: async () => {
        if (!failOnce) return
        failOnce = false
        throw new Error('injected post-packet journal gap')
      },
    } })
    const body = { request_id: randomUUID(), actor: 'promotion-author' }

    await expect(store.create(draft.draft_id, body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: 'injected post-packet journal gap' },
    })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'requests', `${body.request_id}.json`,
    ))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(store.create(draft.draft_id, { ...body, actor: 'changed-author' }))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(store.create('different-draft', body))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(store.create(draft.draft_id, body)).resolves.toMatchObject({
      disposition: 'existing', promotion: { promotion_id: 'promotion-001' },
    })
  })
})

describe('evaluation promotion terminal decisions', () => {
  const decisionBody = (promotion, overrides = {}) => ({
    request_id: randomUUID(),
    decision: 'approved',
    reviewer: 'promotion-reviewer',
    expected_promotion_digest: promotion.promotion_digest,
    ...overrides,
  })

  it('rejects a decision when the proposed draft was superseded after proposal', async () => {
    let currentDraft = draft
    const { root, store } = await setup({ options: {
      drafts: { get: async () => currentDraft },
    } })
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    currentDraft = { ...draft, is_latest: false }

    await expect(store.decide(promotion.promotion_id, decisionBody(promotion)))
      .rejects.toMatchObject({
        code: 'DRAFT_SUPERSESSION_STALE', statusCode: 409,
        details: { draft_id: draft.draft_id },
      })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'decisions', `${promotion.promotion_id}.jsonl`,
    ))).rejects.toMatchObject({ code: 'ENOENT' })
    expect((await store.get(promotion.promotion_id)).status).toBe('proposed')
  })

  it('approves as pending_apply with one append-only decision and zero governed mutation', async () => {
    const { root, store } = await setup()
    const governedPath = join(root, 'governed.json')
    await writeFile(governedPath, `${JSON.stringify(governed)}\n`)
    const before = await readFile(governedPath)
    const created = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const packetPath = join(root, 'state', 'evaluation-promotions', 'promotions', 'promotion-001.json')
    const packetBefore = await readFile(packetPath)

    const decided = await store.decide(created.promotion.promotion_id, decisionBody(created.promotion))

    expect(decided).toMatchObject({
      disposition: 'created',
      promotion: {
        promotion_id: created.promotion.promotion_id,
        promotion_digest: created.promotion.promotion_digest,
        status: 'approved', application_state: 'pending-apply',
        decision: { decision: 'approved', reviewer: 'promotion-reviewer' },
      },
    })
    expect(await readFile(governedPath)).toEqual(before)
    expect(await readFile(packetPath)).toEqual(packetBefore)
    const lines = (await readFile(join(
      root, 'state', 'evaluation-promotions', 'decisions', 'promotion-001.jsonl',
    ), 'utf8')).trim().split('\n')
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0])).toMatchObject({ decision: 'approved', promotion_id: 'promotion-001' })
    expect(await store.get('promotion-001')).toEqual(decided.promotion)
  })

  it.each(['changes-requested', 'rejected'])('requires a non-empty reason for %s', async decision => {
    const { store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })

    await expect(store.decide(promotion.promotion_id, decisionBody(promotion, { decision, reason: ' ' })))
      .rejects.toMatchObject({
        code: 'INVALID_EVALUATION_INPUT', statusCode: 400,
        details: { field: 'reason', decision },
      })
    expect((await store.get(promotion.promotion_id)).status).toBe('proposed')
  })

  it('rejects unknown decision fields, invalid UUIDs, unsupported decisions, and stale packet digests', async () => {
    const { store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const valid = decisionBody(promotion)

    for (const body of [
      { ...valid, request_id: 'not-a-uuid' },
      { ...valid, decision: 'apply' },
      { ...valid, command: 'node apply.mjs' },
    ]) {
      await expect(store.decide(promotion.promotion_id, body))
        .rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT', statusCode: 400 })
    }
    await expect(store.decide(promotion.promotion_id, {
      ...valid, expected_promotion_digest: `sha256:${'f'.repeat(64)}`,
    })).rejects.toMatchObject({
      code: 'PROMOTION_DIGEST_STALE', statusCode: 409,
      details: {
        promotion_id: promotion.promotion_id,
        expected_digest: `sha256:${'f'.repeat(64)}`,
        current_digest: promotion.promotion_digest,
      },
    })
  })

  it('revalidates the exact draft digest at decision time', async () => {
    let currentDraft = draft
    const { store } = await setup({ options: { drafts: { get: async () => currentDraft } } })
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const changedDefinition = { ...draft.definition, query: 'changed after proposal' }
    currentDraft = {
      ...draft, definition: changedDefinition, definition_digest: definitionDigest(changedDefinition),
    }

    await expect(store.decide(promotion.promotion_id, decisionBody(promotion)))
      .rejects.toMatchObject({
        code: 'DRAFT_DIGEST_STALE', statusCode: 409,
        details: {
          draft_id: draft.draft_id,
          expected_digest: promotion.definition_digest,
          current_digest: currentDraft.definition_digest,
        },
      })
  })

  it('revalidates an edit base at decision time', async () => {
    let cases = [governed]
    const { store } = await setup({ options: { catalog: { list: async () => ({ cases }) } } })
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const changedDefinition = { ...baseDefinition, query: 'governed changed after proposal' }
    cases = [{ ...governed, definition: changedDefinition, definition_digest: definitionDigest(changedDefinition) }]

    await expect(store.decide(promotion.promotion_id, decisionBody(promotion)))
      .rejects.toMatchObject({
        code: 'GOVERNED_BASE_STALE', statusCode: 409,
        details: { expected_digest: baseDigest, current_digest: cases[0].definition_digest },
      })
  })

  it('revalidates a new-case collision at decision time', async () => {
    const definition = { ...proposedDefinition, case_id: 'P0-decision-collision' }
    const newDraft = {
      ...draft, kind: 'new', case_id: definition.case_id,
      definition, definition_digest: definitionDigest(definition),
      base_case_id: undefined, base_case_digest: undefined,
    }
    let cases = []
    const { store } = await setup({
      draftRecord: newDraft,
      jobs: [replayForDraft(newDraft)],
      options: { catalog: { list: async () => ({ cases }) } },
    })
    const { promotion } = await store.create(newDraft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    cases = [{ ...governed, case_id: newDraft.case_id, suite: 'phase45' }]

    await expect(store.decide(promotion.promotion_id, decisionBody(promotion)))
      .rejects.toMatchObject({
        code: 'NEW_CASE_ID_COLLISION', statusCode: 409,
        details: { case_id: newDraft.case_id },
      })
  })

  it('lets exactly one simultaneous approve-versus-reject decision become terminal', async () => {
    const { store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const results = await Promise.allSettled([
      store.decide(promotion.promotion_id, decisionBody(promotion)),
      store.decide(promotion.promotion_id, decisionBody(promotion, {
        decision: 'rejected', reason: 'Insufficient evidence.',
      })),
    ])

    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toEqual([
      expect.objectContaining({ reason: expect.objectContaining({ code: 'PROMOTION_DECISION_TERMINAL' }) }),
    ])
    expect(['approved', 'rejected']).toContain((await store.get(promotion.promotion_id)).status)
  })

  it('makes the same terminal request idempotent and conflicts on a changed effect', async () => {
    const { store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const body = decisionBody(promotion, { decision: 'rejected', reason: 'Not ready.' })
    const created = await store.decide(promotion.promotion_id, body)

    await expect(store.decide(promotion.promotion_id, body)).resolves.toMatchObject({
      disposition: 'existing', promotion: { status: 'rejected' },
    })
    await expect(store.decide(promotion.promotion_id, { ...body, decision: 'changes-requested' }))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(store.decide(promotion.promotion_id, decisionBody(promotion)))
      .rejects.toMatchObject({
        code: 'PROMOTION_DECISION_TERMINAL', statusCode: 409,
        details: { promotion_id: promotion.promotion_id, decision: created.promotion.status },
      })
  })

  it('returns the current terminal projection when the original proposal UUID is retried', async () => {
    const { store } = await setup()
    const proposalBody = { request_id: randomUUID(), actor: 'promotion-author' }
    const { promotion } = await store.create(draft.draft_id, proposalBody)
    await store.decide(promotion.promotion_id, decisionBody(promotion))

    await expect(store.create(draft.draft_id, proposalBody)).resolves.toMatchObject({
      disposition: 'existing',
      promotion: { status: 'approved', application_state: 'pending-apply' },
    })
  })

  it('repairs terminal Activity from the durable decision on exact retry', async () => {
    let failDecisionOnce = true
    const effects = []
    const { store } = await setup({ options: {
      persistActivity: async effect => {
        effects.push(effect)
        if (effect.type === 'evaluation.promotion.decided' && failDecisionOnce) {
          failDecisionOnce = false
          throw new Error('injected decision Activity failure')
        }
        return effect
      },
    } })
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const body = decisionBody(promotion)

    await expect(store.decide(promotion.promotion_id, body))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    await expect(store.decide(promotion.promotion_id, body)).resolves.toMatchObject({
      disposition: 'existing', promotion: { status: 'approved', application_state: 'pending-apply' },
    })
    const decisionEffects = effects.filter(effect => effect.type === 'evaluation.promotion.decided')
    expect(decisionEffects).toHaveLength(2)
    expect(decisionEffects[1]).toEqual(decisionEffects[0])
  })

  it('recovers a post-decision request-journal gap only for the decision canonical effect', async () => {
    let failOnce = true
    const { root, store } = await setup({ options: {
      afterDecisionPersisted: async () => {
        if (!failOnce) return
        failOnce = false
        throw new Error('injected post-decision journal gap')
      },
    } })
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const body = decisionBody(promotion, { reason: 'Approved with evidence.' })

    await expect(store.decide(promotion.promotion_id, body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: 'injected post-decision journal gap' },
    })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'requests', `${body.request_id}.json`,
    ))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(store.decide(promotion.promotion_id, {
      ...body, decision: 'rejected', reason: 'Changed to reject.',
    })).rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(store.decide(promotion.promotion_id, { ...body, reviewer: 'changed-reviewer' }))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(store.decide(promotion.promotion_id, { ...body, reason: 'Changed approval reason.' }))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(store.decide(promotion.promotion_id, body)).resolves.toMatchObject({
      disposition: 'existing', promotion: { status: 'approved' },
    })
  })
})

describe('evaluation promotion apply reconciliation', () => {
  it('projects approved work as awaiting apply with a shell-safe explicit feature-worktree command and no read effects', async () => {
    const { root, store } = await setup()
    const promotion = await approvePromotion(store)
    const appliesRoot = join(root, 'state', 'evaluation-promotion-applies')

    const projected = await store.get(promotion.promotion_id)

    expect(projected).toMatchObject({
      application_state: 'pending-apply', application_label: 'Awaiting apply', apply_attempt: null,
      apply_command: `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/apply-evaluation-promotion.mjs --state-root '${join(root, 'state')}' --promotion 'promotion-001' --repo-root '/absolute/non-protected-feature-worktree'`,
    })
    await expect(access(appliesRoot)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('keeps an incomplete durable attempt pending and exposes exact journal recovery guidance', async () => {
    const { root, store } = await setup()
    const promotion = await approvePromotion(store)
    const { attempt, prepared } = await appendAttempt(root, promotion, ['prepared'])

    const projected = await store.get(promotion.promotion_id)

    expect(projected).toMatchObject({
      application_state: 'pending-apply', application_label: 'Awaiting apply',
      apply_attempt: {
        attempt_id: attempt.identity.attempt_id, status: 'incomplete', phase: 'prepared',
        canonical_target_root: prepared.canonical_target_root,
        recovery_guidance: `Re-run the apply command to resume durable attempt ${attempt.identity.attempt_id} after prepared. Replace --repo-root '/absolute/non-protected-feature-worktree' with the same original canonical target root '${prepared.canonical_target_root}'.`,
      },
    })
    expect(projected.apply_command).toContain("--repo-root '/absolute/non-protected-feature-worktree'")
    expect(projected.apply_command).not.toContain(`--repo-root '${prepared.canonical_target_root}'`)
  })

  it('projects a validated complete attempt as applied to a worktree without claiming authoritative activation', async () => {
    const { root, store } = await setup()
    const promotion = await approvePromotion(store)
    const { attempt, prepared } = await appendAttempt(root, promotion)

    await expect(store.list()).resolves.toEqual([
      expect.objectContaining({
        application_state: 'applied-to-worktree', application_label: 'Applied to worktree',
        apply_attempt: {
          attempt_id: attempt.identity.attempt_id, status: 'complete', phase: 'complete',
          canonical_target_root: prepared.canonical_target_root,
          target_file: prepared.target_file, resulting_digest: prepared.resulting_digest,
          recovery_guidance: null,
        },
      }),
    ])
  })

  it('derives Active only from the current authoritative suite digest and falls back when it changes', async () => {
    let authoritative = [governed]
    const { root, store } = await setup({ options: {
      catalog: { list: async () => ({ cases: authoritative }) },
    } })
    const promotion = await approvePromotion(store)
    await appendAttempt(root, promotion)
    authoritative = [{
      ...governed, definition: proposedDefinition, definition_digest: proposedDigest,
    }]

    await expect(store.get(promotion.promotion_id)).resolves.toMatchObject({
      application_state: 'active', application_label: 'Active',
    })
    authoritative = [governed]
    await expect(store.get(promotion.promotion_id)).resolves.toMatchObject({
      application_state: 'applied-to-worktree', application_label: 'Applied to worktree',
    })
  })

  it('fails closed on malformed, redirected, and promotion-mismatched durable attempts', async () => {
    const malformed = await setup()
    const malformedPromotion = await approvePromotion(malformed.store)
    const attemptsRoot = join(malformed.root, 'state', 'evaluation-promotion-applies', 'attempts')
    await mkdir(attemptsRoot, { recursive: true })
    await writeFile(join(attemptsRoot, 'malformed.jsonl'), '{"partial":')
    await expect(malformed.store.get(malformedPromotion.promotion_id)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
    })
    await expect(malformed.store.listResult()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
    })

    const redirected = await setup()
    const redirectedPromotion = await approvePromotion(redirected.store)
    const { attempt } = await appendAttempt(redirected.root, redirectedPromotion)
    const outside = join(redirected.root, 'outside-attempt.jsonl')
    await rename(attempt.path, outside)
    await symlink(outside, attempt.path)
    await expect(redirected.store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
    })

    const mismatched = await setup()
    const mismatchedPromotion = await approvePromotion(mismatched.store)
    await appendAttempt(mismatched.root, mismatchedPromotion, ['prepared'], {
      promotion_digest: digest('6'),
    })
    await expect(mismatched.store.get(mismatchedPromotion.promotion_id)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/attempt.*promotion|promotion.*attempt/i) },
    })
  })
})

describe('evaluation promotion global request recovery', () => {
  const approve = (promotion, requestId) => ({
    request_id: requestId,
    decision: 'approved',
    reviewer: 'global-reviewer',
    expected_promotion_digest: promotion.promotion_digest,
  })

  it('conflicts decision B after decision A became durable without its journal, then repairs exact A', async () => {
    let failOnce = true
    const { root, store } = await setupPair({
      afterDecisionPersisted: async () => {
        if (!failOnce) return
        failOnce = false
        throw new Error('injected decision journal gap')
      },
    })
    const createdA = await store.create(draft.draft_id, { request_id: randomUUID(), actor: 'author-a' })
    const createdB = await store.create(secondDraft.draft_id, { request_id: randomUUID(), actor: 'author-b' })
    const requestId = randomUUID()
    const bodyA = approve(createdA.promotion, requestId)

    await expect(store.decide(createdA.promotion.promotion_id, bodyA))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    await expect(store.decide(createdB.promotion.promotion_id, approve(createdB.promotion, requestId)))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'decisions', `${createdB.promotion.promotion_id}.jsonl`,
    ))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(store.decide(createdA.promotion.promotion_id, bodyA)).resolves.toMatchObject({
      disposition: 'existing', promotion: { promotion_id: createdA.promotion.promotion_id, status: 'approved' },
    })
    expect(JSON.parse(await readFile(join(
      root, 'state', 'evaluation-promotions', 'requests', `${requestId}.json`,
    ), 'utf8'))).toEqual({
      schema_version: 1,
      request_id: requestId,
      effect: {
        kind: 'decision', promotion_id: createdA.promotion.promotion_id,
        decision: 'approved', reviewer: 'global-reviewer', reason: null,
        expected_promotion_digest: createdA.promotion.promotion_digest,
      },
      promotion_id: createdA.promotion.promotion_id,
    })
  })

  it('returns stable reuse conflict when decision A journal UUID is used for decision B', async () => {
    const { root, store } = await setupPair()
    const createdA = await store.create(draft.draft_id, { request_id: randomUUID(), actor: 'author-a' })
    const createdB = await store.create(secondDraft.draft_id, { request_id: randomUUID(), actor: 'author-b' })
    const requestId = randomUUID()
    await store.decide(createdA.promotion.promotion_id, approve(createdA.promotion, requestId))

    await expect(store.decide(createdB.promotion.promotion_id, approve(createdB.promotion, requestId)))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'decisions', `${createdB.promotion.promotion_id}.jsonl`,
    ))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('returns stable reuse conflict when a creation journal UUID is used for a decision', async () => {
    const { root, store } = await setupPair()
    const requestId = randomUUID()
    await store.create(draft.draft_id, { request_id: requestId, actor: 'author-a' })
    const createdB = await store.create(secondDraft.draft_id, { request_id: randomUUID(), actor: 'author-b' })

    await expect(store.decide(createdB.promotion.promotion_id, approve(createdB.promotion, requestId)))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'decisions', `${createdB.promotion.promotion_id}.jsonl`,
    ))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('returns stable reuse conflict when a decision journal UUID is used for creation', async () => {
    const { root, store } = await setupPair()
    const createdA = await store.create(draft.draft_id, { request_id: randomUUID(), actor: 'author-a' })
    const requestId = randomUUID()
    await store.decide(createdA.promotion.promotion_id, approve(createdA.promotion, requestId))

    await expect(store.create(secondDraft.draft_id, { request_id: requestId, actor: 'author-b' }))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'promotions', 'promotion-b.json',
    ))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('conflicts creation after a decision became durable without its journal', async () => {
    let failOnce = true
    const { root, store } = await setupPair({
      afterDecisionPersisted: async () => {
        if (!failOnce) return
        failOnce = false
        throw new Error('injected decision journal gap')
      },
    })
    const created = await store.create(draft.draft_id, { request_id: randomUUID(), actor: 'author-a' })
    const requestId = randomUUID()
    await expect(store.decide(created.promotion.promotion_id, approve(created.promotion, requestId)))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })

    await expect(store.create(secondDraft.draft_id, { request_id: requestId, actor: 'author-b' }))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    expect(await store.list()).toHaveLength(1)
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'promotions', 'promotion-b.json',
    ))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('conflicts a decision after creation became durable without its journal', async () => {
    const failedDraftId = draft.draft_id
    const { root, store } = await setupPair({
      afterPromotionPersisted: async ({ packet }) => {
        if (packet.draft_id === failedDraftId) throw new Error('injected creation journal gap')
      },
    })
    const decisionTarget = await store.create(secondDraft.draft_id, {
      request_id: randomUUID(), actor: 'author-b',
    })
    const requestId = randomUUID()
    await expect(store.create(draft.draft_id, { request_id: requestId, actor: 'author-a' }))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })

    await expect(store.decide(
      decisionTarget.promotion.promotion_id,
      approve(decisionTarget.promotion, requestId),
    )).rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'decisions', `${decisionTarget.promotion.promotion_id}.jsonl`,
    ))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('conflicts creation B after creation A became durable without its journal', async () => {
    let failOnce = true
    const { store } = await setupPair({
      afterPromotionPersisted: async () => {
        if (!failOnce) return
        failOnce = false
        throw new Error('injected creation journal gap')
      },
    })
    const requestId = randomUUID()
    await expect(store.create(draft.draft_id, { request_id: requestId, actor: 'author' }))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })

    await expect(store.create(secondDraft.draft_id, { request_id: requestId, actor: 'author' }))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    expect(await store.list()).toHaveLength(1)
  })

  it('fails persistence when multiple durable effects claim one missing request journal', async () => {
    const { root, store } = await setupPair()
    const bodyA = { request_id: randomUUID(), actor: 'author-a' }
    const bodyB = { request_id: randomUUID(), actor: 'author-b' }
    const createdA = await store.create(draft.draft_id, bodyA)
    const createdB = await store.create(secondDraft.draft_id, bodyB)
    const packetBPath = join(
      root, 'state', 'evaluation-promotions', 'promotions', `${createdB.promotion.promotion_id}.json`,
    )
    const packetB = JSON.parse(await readFile(packetBPath, 'utf8'))
    await writeFile(packetBPath, `${JSON.stringify({ ...packetB, request_id: bodyA.request_id })}\n`)
    await unlink(join(root, 'state', 'evaluation-promotions', 'requests', `${bodyA.request_id}.json`))

    await expect(store.create(draft.draft_id, bodyA)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/multiple.*request/i) },
    })
    expect((await store.get(createdA.promotion.promotion_id)).promotion_id)
      .toBe(createdA.promotion.promotion_id)
  })

  it('takes a decision-first snapshot so a concurrent packet and decision stay self-consistent', async () => {
    let releaseSnapshot
    let gateArmed = false
    let snapshotReached = false
    const snapshotGate = new Promise(resolve => { releaseSnapshot = resolve })
    const { root, store } = await setup({ options: {
      afterDurableFirstSnapshot: async () => {
        if (!gateArmed) return
        snapshotReached = true
        await snapshotGate
      },
    } })
    await store.create(draft.draft_id, { request_id: randomUUID(), actor: 'author-a' })
    gateArmed = true
    const attempt = store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'duplicate-author',
    }).catch(error => error)
    await vi.waitUntil(() => snapshotReached, { timeout: 500, interval: 5 })

    const secondary = await createEvaluationPromotionStore({
      stateRoot: join(root, 'state'),
      drafts: { get: async draftId => draftId === secondDraft.draft_id ? secondDraft : draft },
      catalog: { list: async () => ({ cases: [governed] }) },
      replays: { list: async () => [
        replay(),
        replayForDraft(secondDraft, { run_id: 'eval-phase0-promotion-second' }),
      ] },
      identity: () => 'promotion-b',
      now: () => '2026-08-06T02:00:00.000Z',
    })
    let createdB
    try {
      createdB = await secondary.create(secondDraft.draft_id, {
        request_id: randomUUID(), actor: 'author-b',
      })
      await secondary.decide(createdB.promotion.promotion_id, approve(createdB.promotion, randomUUID()))
    } finally { releaseSnapshot() }

    await expect(attempt).resolves.toMatchObject({
      code: 'PROMOTION_ALREADY_EXISTS', statusCode: 409,
    })
    await expect(store.get(createdB.promotion.promotion_id)).resolves.toMatchObject({
      promotion_id: createdB.promotion.promotion_id, status: 'approved',
    })
  })
})

describe('evaluation promotion durable integrity', () => {
  it('recreates the store from one immutable packet and one terminal decision', async () => {
    const { root, store } = await setup()
    const created = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const body = {
      request_id: randomUUID(), decision: 'approved', reviewer: 'promotion-reviewer',
      expected_promotion_digest: created.promotion.promotion_digest,
    }
    await store.decide(created.promotion.promotion_id, body)

    const recreated = await createEvaluationPromotionStore({
      stateRoot: join(root, 'state'),
      drafts: { get: async () => draft },
      catalog: { list: async () => ({ cases: [governed] }) },
      replays: { list: async () => [replay()] },
    })

    expect(await recreated.list()).toEqual([
      expect.objectContaining({
        promotion_id: created.promotion.promotion_id,
        status: 'approved', application_state: 'pending-apply',
      }),
    ])
    await expect(recreated.decide(created.promotion.promotion_id, body)).resolves.toMatchObject({
      disposition: 'existing', promotion: { status: 'approved' },
    })
  })

  it('fails closed when an immutable promotion packet no longer matches its digest', async () => {
    const { root, store } = await setup()
    await store.create(draft.draft_id, { request_id: randomUUID(), actor: 'promotion-author' })
    const path = join(root, 'state', 'evaluation-promotions', 'promotions', 'promotion-001.json')
    const packet = JSON.parse(await readFile(path, 'utf8'))
    await writeFile(path, `${JSON.stringify({
      ...packet,
      definition_delta: { ...packet.definition_delta, proposed: { ...packet.definition_delta.proposed, query: 'tampered' } },
    })}\n`)

    await expect(store.get('promotion-001')).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/promotion.*digest/i) },
    })
  })

  it('binds a loaded promotion packet identity to the requested source filename', async () => {
    const { root, store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    await redirectPromotionPacket(root, promotion.promotion_id, 'promotion-redirected')

    await expect(store.get(promotion.promotion_id)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/promotion.*source|source.*promotion/i) },
    })
  })

  it('binds every listed promotion packet identity to its source filename', async () => {
    const { root, store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    await redirectPromotionPacket(root, promotion.promotion_id, 'promotion-redirected')

    await expect(store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/promotion.*source|source.*promotion/i) },
    })
  })

  it('rejects a redirected packet before writing a decision under its embedded identity', async () => {
    const { root, store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    await redirectPromotionPacket(root, promotion.promotion_id, 'promotion-redirected')

    await expect(store.decide(promotion.promotion_id, {
      request_id: randomUUID(), decision: 'approved', reviewer: 'promotion-reviewer',
      expected_promotion_digest: promotion.promotion_digest,
    })).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'decisions', 'promotion-redirected.jsonl',
    ))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(
      root, 'state', 'evaluation-promotions', 'decisions', `${promotion.promotion_id}.jsonl`,
    ))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('binds a terminal decision identity to its source filename', async () => {
    const { root, store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    await store.decide(promotion.promotion_id, {
      request_id: randomUUID(), decision: 'approved', reviewer: 'promotion-reviewer',
      expected_promotion_digest: promotion.promotion_digest,
    })
    const path = join(root, 'state', 'evaluation-promotions', 'decisions', `${promotion.promotion_id}.jsonl`)
    const decision = JSON.parse((await readFile(path, 'utf8')).trim())
    const redirected = { ...decision, promotion_id: 'promotion-redirected' }
    const { decision_digest: _digest, ...payload } = redirected
    await writeFile(path, `${JSON.stringify({ ...payload, decision_digest: decisionDigest(payload) })}\n`)

    await expect(store.get(promotion.promotion_id)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/decision.*promotion|promotion.*decision/i) },
    })
  })

  it('rejects unconfined promotion IDs before any filesystem lookup', async () => {
    const { root, store } = await setup()
    await writeFile(join(root, 'state', 'evaluation-promotions', 'escape.json'), '{}\n')

    await expect(store.get('../escape')).rejects.toMatchObject({
      code: 'EVALUATION_CASE_NOT_FOUND', statusCode: 404,
      details: { promotion_id: '../escape' },
    })
  })

  it('fails closed on a request journal that points outside promotion storage', async () => {
    const { root, store } = await setup()
    const body = { request_id: randomUUID(), actor: 'promotion-author' }
    await store.create(draft.draft_id, body)
    const path = join(root, 'state', 'evaluation-promotions', 'requests', `${body.request_id}.json`)
    const request = JSON.parse(await readFile(path, 'utf8'))
    await writeFile(path, `${JSON.stringify({ ...request, promotion_id: '../escape' })}\n`)

    await expect(store.create(draft.draft_id, body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/request.*promotion_id/i) },
    })
  })

  it('fails closed when a valid-looking creation request redirects promotion A to B', async () => {
    const { root, store } = await setupPair()
    const bodyA = { request_id: randomUUID(), actor: 'author-a' }
    const bodyB = { request_id: randomUUID(), actor: 'author-b' }
    await store.create(draft.draft_id, bodyA)
    await store.create(secondDraft.draft_id, bodyB)
    const path = join(root, 'state', 'evaluation-promotions', 'requests', `${bodyA.request_id}.json`)
    const record = JSON.parse(await readFile(path, 'utf8'))
    await writeFile(path, `${JSON.stringify({ ...record, promotion_id: 'promotion-b' })}\n`)

    await expect(store.create(draft.draft_id, bodyA)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/creation packet binding/i) },
    })
  })

  it('binds a creation request record to its filename UUID and canonical effect', async () => {
    const { root, store } = await setup()
    const body = { request_id: randomUUID(), actor: 'promotion-author' }
    await store.create(draft.draft_id, body)
    const path = join(root, 'state', 'evaluation-promotions', 'requests', `${body.request_id}.json`)
    const record = JSON.parse(await readFile(path, 'utf8'))

    await writeFile(path, `${JSON.stringify({ ...record, request_id: randomUUID() })}\n`)
    await expect(store.create(draft.draft_id, body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/request_id/i) },
    })

    await writeFile(path, `${JSON.stringify({
      ...record, effect: { ...record.effect, actor: 'tampered-author' },
    })}\n`)
    await expect(store.create(draft.draft_id, body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/creation packet binding/i) },
    })
  })

  it('binds the creation packet request UUID to its request journal', async () => {
    const { root, store } = await setup()
    const body = { request_id: randomUUID(), actor: 'promotion-author' }
    const { promotion } = await store.create(draft.draft_id, body)
    const path = join(root, 'state', 'evaluation-promotions', 'promotions', `${promotion.promotion_id}.json`)
    const packet = JSON.parse(await readFile(path, 'utf8'))
    await writeFile(path, `${JSON.stringify({ ...packet, request_id: randomUUID() })}\n`)

    await expect(store.create(draft.draft_id, body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/creation packet binding/i) },
    })
  })

  it('fails closed when a valid-looking decision request redirects promotion A to B', async () => {
    const { root, store } = await setupPair()
    const createdA = await store.create(draft.draft_id, { request_id: randomUUID(), actor: 'author-a' })
    const createdB = await store.create(secondDraft.draft_id, { request_id: randomUUID(), actor: 'author-b' })
    const bodyA = {
      request_id: randomUUID(), decision: 'approved', reviewer: 'reviewer-a',
      expected_promotion_digest: createdA.promotion.promotion_digest,
    }
    const bodyB = {
      request_id: randomUUID(), decision: 'approved', reviewer: 'reviewer-b',
      expected_promotion_digest: createdB.promotion.promotion_digest,
    }
    await store.decide(createdA.promotion.promotion_id, bodyA)
    await store.decide(createdB.promotion.promotion_id, bodyB)
    const path = join(root, 'state', 'evaluation-promotions', 'requests', `${bodyA.request_id}.json`)
    const record = JSON.parse(await readFile(path, 'utf8'))
    await writeFile(path, `${JSON.stringify({ ...record, promotion_id: createdB.promotion.promotion_id })}\n`)

    await expect(store.decide(createdA.promotion.promotion_id, bodyA)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/decision binding/i) },
    })
  })

  it('binds a terminal decision request UUID to its persisted decision effect', async () => {
    const { root, store } = await setup()
    const { promotion } = await store.create(draft.draft_id, {
      request_id: randomUUID(), actor: 'promotion-author',
    })
    const body = {
      request_id: randomUUID(), decision: 'approved', reviewer: 'reviewer-a', reason: 'Reviewed.',
      expected_promotion_digest: promotion.promotion_digest,
    }
    await store.decide(promotion.promotion_id, body)
    const path = join(root, 'state', 'evaluation-promotions', 'decisions', `${promotion.promotion_id}.jsonl`)
    const decision = JSON.parse((await readFile(path, 'utf8')).trim())
    const changed = { ...decision, request_id: randomUUID() }
    const { decision_digest: _digest, ...payload } = changed
    await writeFile(path, `${JSON.stringify({ ...payload, decision_digest: decisionDigest(payload) })}\n`)

    await expect(store.decide(promotion.promotion_id, body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/decision binding/i) },
    })

    const changedReviewer = { ...decision, reviewer: 'tampered-reviewer' }
    const { decision_digest: _reviewerDigest, ...reviewerPayload } = changedReviewer
    await writeFile(path, `${JSON.stringify({
      ...reviewerPayload, decision_digest: decisionDigest(reviewerPayload),
    })}\n`)
    await expect(store.decide(promotion.promotion_id, body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      details: { reason: expect.stringMatching(/decision binding/i) },
    })
  })
})
