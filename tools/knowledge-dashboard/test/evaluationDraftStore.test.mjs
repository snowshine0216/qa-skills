import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { createEvaluationCatalog } from '../lib/evaluationCatalog.mjs'
import { createEvaluationDraftStore } from '../lib/evaluationDraftStore.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const roots = []
const phase0Definition = () => ({
  case_id: 'P0-document-object', feature_id: 'BCIN-9005',
  query: 'microstrategy document prompt layout', evidence_fixture: 'MicroStrategy document object',
  required_behavior: 'Retrieve document-specific knowledge.', required_negatives: 'Dashboard-only article.',
  primary_assertion: 'object:document is present', as_of: '2026-08-03T00:00:00.000Z',
  source_snapshot_id: 'source-26.08-v1', knowledge_snapshot_id: 'knowledge-26.08-v1', limit: 5,
  mutation_guard: 'facets', required_facets: { product_objects: ['document'] },
  assert_selected_facets: { product_objects: ['document'] }, exact_rank1: 'domain:session-filtering',
  excluded_keys: ['BCFR-100'], expected_empty: false,
  positives: ['domain:session-filtering'], negatives: ['xf:upload-security'],
  gates: { recall: 1, precision: 1, ndcg: 1 },
  fixtures: [
    { artifact_id: 'domain:session-filtering', label: 'positive', search_text: 'microstrategy document prompt layout', facets: { product_objects: ['document'] } },
    { artifact_id: 'xf:upload-security', label: 'negative', search_text: 'microstrategy document prompt layout', boost: 20, facets: { product_objects: ['dashboard'] } },
  ],
})
const phase45Definition = () => ({
  case_id: 'XF-BCIN-8211-error-dismiss', feature_id: 'BCIN-8211',
  query: 'recoverable error dialog dismiss re-entry loading', evidence_fixture: 'Sort interaction with recoverable error',
  required_behavior: 'Retrieve error-dialog dismissal and re-entry pattern.', required_negatives: 'Upload security pattern.',
  primary_assertion: 'Required Recall@100 = 1.00; hard-negative hits = 0', as_of: '2026-08-03T00:00:00.000Z',
  source_snapshot_id: 'source-26.08-v1', knowledge_snapshot_id: 'knowledge-26.08-v1', limit: 100,
  min_overlap: 2, expected_projection_errors: 1, expected_empty: false, mutation_guard: 'projection',
  positives: ['xf:error-dismiss'], negatives: ['xf:upload-security'],
  gates: { recall: 1, precision: 0.75, ndcg: 0.9 },
  fixtures: [
    { artifact_id: 'xf:error-dismiss', label: 'positive', search_text: 'recoverable error dialog dismiss re-entry loading', projection_valid: true },
    { artifact_id: 'xf:upload-security', label: 'negative', search_text: 'malicious file upload size', projection_valid: false },
  ],
})

const digestFile = async path => createHash('sha256').update(await readFile(path)).digest('hex')
const writeSuite = (root, suite, cases) => writeFile(
  join(root, 'cases', `${suite}.json`),
  `${JSON.stringify({ schema_version: 1, suite, cases }, null, 2)}\n`,
)
const makeCatalog = ({ cases = [
  { case_id: 'P0-document-object', suite: 'phase0', definition: phase0Definition(), definition_digest: definitionDigest(phase0Definition()) },
  { case_id: 'XF-BCIN-8211-error-dismiss', suite: 'phase45', definition: phase45Definition(), definition_digest: definitionDigest(phase45Definition()) },
] } = {}) => Object.freeze({ list: async () => ({ cases }) })
const legacyDraft = (draftId, createdAt, overrides = {}) => ({
  schema_version: 1, draft_id: draftId, case_id: 'P0-document-object', suite: 'phase0',
  query: 'legacy query', enabled: false, application_state: 'not-enabled', created_at: createdAt,
  ...overrides,
})
const setup = async ({ catalog = makeCatalog(), identities = ['draft-001', 'draft-002', 'draft-003'], storeOptions = {} } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'evaluation-draft-store-'))
  roots.push(root)
  await mkdir(join(root, 'state'), { recursive: true })
  let index = 0
  return {
    root,
    store: createEvaluationDraftStore({
      stateRoot: join(root, 'state'), catalog,
      now: () => `2026-08-05T10:00:0${index}.000Z`, identity: () => identities[index++],
      ...storeOptions,
    }),
  }
}

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('evaluation draft store', () => {
  it('saves a complete inactive schema-v2 edit revision without changing the governed definition', async () => {
    const { root, store } = await setup()
    const governedPath = join(root, 'governed.json')
    await writeFile(governedPath, `${JSON.stringify(phase0Definition())}\n`)
    const before = await digestFile(governedPath)
    const definition = { ...phase0Definition(), required_behavior: 'Retrieve the edited document knowledge.' }

    const saved = await store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()), definition, actor: 'qa-operator',
    })

    expect(saved).toMatchObject({
      schema_version: 2, definition_schema_version: 1, draft_id: 'draft-001',
      kind: 'edit', base_case_id: 'P0-document-object',
      base_case_digest: definitionDigest(phase0Definition()), target_suite: 'phase0',
      definition, definition_digest: definitionDigest(definition), enabled: false,
      application_state: 'not-enabled', actor: 'qa-operator', completeness: 'complete',
    })
    expect(await store.get('draft-001')).toEqual(saved)
    expect(await store.list()).toEqual([expect.objectContaining({ draft_id: 'draft-001', is_latest: true })])
    expect(await digestFile(governedPath)).toBe(before)
  })

  it('creates immutable successor revisions and rejects a stale or identity-changing fork', async () => {
    const { store } = await setup()
    const baseDigest = definitionDigest(phase0Definition())
    const firstDefinition = { ...phase0Definition(), query: 'first draft query' }
    const first = await store.save({
      kind: 'edit', base_case_id: 'P0-document-object', expected_base_digest: baseDigest,
      definition: firstDefinition, actor: 'qa-operator',
    })
    const secondDefinition = { ...firstDefinition, query: 'second draft query' }
    const second = await store.save({
      kind: 'edit', base_case_id: 'P0-document-object', expected_base_digest: baseDigest,
      supersedes_draft_id: first.draft_id, definition: secondDefinition, actor: 'qa-operator',
    })

    expect(await store.list()).toEqual([
      expect.objectContaining({ draft_id: first.draft_id, is_latest: false, definition: firstDefinition }),
      expect.objectContaining({ draft_id: second.draft_id, is_latest: true, definition: secondDefinition }),
    ])
    await expect(store.save({
      kind: 'edit', base_case_id: 'P0-document-object', expected_base_digest: baseDigest,
      supersedes_draft_id: first.draft_id, definition: firstDefinition, actor: 'qa-operator',
    })).rejects.toMatchObject({ code: 'DRAFT_SUPERSESSION_STALE', statusCode: 409 })
    await expect(store.save({
      kind: 'new', target_suite: 'phase45', supersedes_draft_id: second.draft_id,
      definition: { ...phase45Definition(), case_id: 'different-case' }, actor: 'qa-operator',
    })).rejects.toMatchObject({ code: 'DRAFT_SUPERSESSION_STALE', statusCode: 409 })
  })

  it('keeps legacy-incomplete revisions inspectable and rehydrates a governed successor with provenance', async () => {
    const { root, store } = await setup()
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await writeFile(join(draftRoot, 'legacy-edit.json'), `${JSON.stringify({
      schema_version: 1, draft_id: 'legacy-edit', case_id: 'P0-document-object', suite: 'phase0',
      query: 'legacy changed query', dataset: 'knowledge/inventory/artifacts.json',
      expected_result: 'old simplified result', required_positives: ['domain:session-filtering'],
      hard_negatives: ['xf:upload-security'], gates: { recall: 1 },
      enabled: false, application_state: 'not-enabled', created_at: '2026-08-04T10:00:00.000Z',
    }, null, 2)}\n`)

    const legacy = await store.get('legacy-edit')
    expect(legacy).toMatchObject({
      schema_version: 1, completeness: 'legacy-incomplete', is_latest: true,
      kind: 'edit', base_case_id: 'P0-document-object', target_suite: 'phase0',
      replay_eligibility: {
        eligible: false,
        refusal: { code: 'LEGACY_INCOMPLETE_DRAFT', retryable: false },
      },
      rehydration: {
        available: true, base_case_id: 'P0-document-object',
        base_case_digest: definitionDigest(phase0Definition()), target_suite: 'phase0',
      },
    })

    const definition = { ...phase0Definition(), query: 'complete rehydrated query' }
    const successor = await store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()),
      supersedes_draft_id: 'legacy-edit', definition, actor: 'qa-operator',
    })
    expect(successor).toMatchObject({
      schema_version: 2, legacy_source_draft_id: 'legacy-edit',
      supersedes_draft_id: 'legacy-edit', completeness: 'complete', definition,
    })
    expect((await store.get('legacy-edit')).is_latest).toBe(false)
  })

  it('marks a legacy new-case draft as requiring a complete definition before a schema-v2 successor', async () => {
    const { root, store } = await setup()
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await writeFile(join(draftRoot, 'legacy-new.json'), `${JSON.stringify({
      schema_version: 1, draft_id: 'legacy-new', case_id: 'P0-brand-new', suite: 'phase0',
      query: 'legacy query', enabled: false, created_at: '2026-08-04T10:00:00.000Z',
    })}\n`)

    expect(await store.get('legacy-new')).toMatchObject({
      completeness: 'legacy-incomplete', kind: 'new', target_suite: 'phase0',
      rehydration: { available: false, required: 'complete-schema-v1-definition' },
      replay_eligibility: { eligible: false, refusal: { code: 'LEGACY_INCOMPLETE_DRAFT' } },
    })
    await expect(store.save({
      kind: 'new', target_suite: 'phase0', supersedes_draft_id: 'legacy-new',
      definition: { ...phase0Definition(), case_id: 'P0-brand-new', fixtures: [] }, actor: 'qa-operator',
    })).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT', statusCode: 400 })
  })

  it('allows only one simultaneous revision for the same draft series', async () => {
    const { store } = await setup({ identities: ['draft-root', 'draft-race-a', 'draft-race-b'] })
    const initial = await store.save({
      kind: 'new', target_suite: 'phase0', actor: 'qa-operator',
      definition: { ...phase0Definition(), case_id: 'P0-concurrent-new' },
    })
    const successor = query => ({
      kind: 'new', target_suite: 'phase0', actor: 'qa-operator', supersedes_draft_id: initial.draft_id,
      definition: { ...initial.definition, query },
    })

    const results = await Promise.allSettled([
      store.save(successor('successor A')), store.save(successor('successor B')),
    ])

    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toEqual([
      expect.objectContaining({ reason: expect.objectContaining({ code: 'DRAFT_SUPERSESSION_STALE' }) }),
    ])
    expect(await store.list()).toHaveLength(2)
  })

  it('enforces the exact edit/new unions and stable validation errors', async () => {
    const { store } = await setup()
    const validEdit = {
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()),
      definition: phase0Definition(), actor: 'qa-operator',
    }
    const invalidBodies = [
      { ...validEdit, target_suite: 'phase0' },
      { ...validEdit, expected_base_digest: 'not-a-digest' },
      { ...validEdit, definition: { ...phase0Definition(), case_id: 'renamed' } },
      { kind: 'new', target_suite: 'golden', definition: phase0Definition(), actor: 'qa-operator' },
      { kind: 'new', target_suite: 'phase0', definition: phase0Definition(), actor: '', extra: true },
      { kind: 'unknown', definition: phase0Definition(), actor: 'qa-operator' },
    ]

    for (const body of invalidBodies) {
      await expect(store.save(body)).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT', statusCode: 400 })
    }
  })

  it('rejects stale governed bases and new IDs that collide in either retrieval suite', async () => {
    const { store } = await setup()
    await expect(store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: `sha256:${'0'.repeat(64)}`,
      definition: phase0Definition(), actor: 'qa-operator',
    })).rejects.toMatchObject({
      code: 'GOVERNED_BASE_STALE', statusCode: 409,
      details: { expected_digest: `sha256:${'0'.repeat(64)}`, current_digest: definitionDigest(phase0Definition()) },
    })
    await expect(store.save({
      kind: 'new', target_suite: 'phase45',
      definition: { ...phase45Definition(), case_id: 'P0-document-object' }, actor: 'qa-operator',
    })).rejects.toMatchObject({ code: 'NEW_CASE_ID_COLLISION', statusCode: 409 })
  })

  it('rechecks the governed digest inside the series claim before writing', async () => {
    const currentDigest = definitionDigest(phase0Definition())
    const changedDigest = `sha256:${'a'.repeat(64)}`
    let reads = 0
    const catalog = makeCatalog()
    const changingCatalog = Object.freeze({
      list: async () => {
        reads += 1
        const result = await catalog.list()
        return reads === 1 ? result : {
          cases: result.cases.map(item => item.case_id === 'P0-document-object'
            ? { ...item, definition_digest: changedDigest }
            : item),
        }
      },
    })
    const { store } = await setup({ catalog: changingCatalog })

    await expect(store.save({
      kind: 'edit', base_case_id: 'P0-document-object', expected_base_digest: currentDigest,
      definition: phase0Definition(), actor: 'qa-operator',
    })).rejects.toMatchObject({
      code: 'GOVERNED_BASE_STALE', details: { current_digest: changedDigest },
    })
    expect(await store.list()).toEqual([])
  })

  it('returns stable persistence errors for corrupt revisions and refuses unconfined generated IDs', async () => {
    const corrupt = await setup()
    const draftRoot = join(corrupt.root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await writeFile(join(draftRoot, 'broken.json'), '{"schema_version":2,')
    await expect(corrupt.store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500,
      message: 'Unable to read evaluation draft',
    })

    const unsafe = await setup({ identities: ['../escaped'] })
    await expect(unsafe.store.save({
      kind: 'new', target_suite: 'phase0', actor: 'qa-operator',
      definition: { ...phase0Definition(), case_id: 'P0-confined' },
    })).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })

  it('fails closed when a persisted schema-v2 envelope is forged or its filename changes identity', async () => {
    const mutations = [
      record => ({ ...record, series_id: 'new:phase45:forged' }),
      record => ({ ...record, definition_digest: `sha256:${'0'.repeat(64)}` }),
      record => ({ ...record, enabled: true }),
      record => ({ ...record, case_id: 'P0-forged-identity' }),
      record => ({ ...record, schema_version: 3 }),
      record => ({ ...record, definition_schema_version: 2 }),
      record => ({ ...record, definition: { ...record.definition, limit: 0 } }),
      record => ({ ...record, replay_eligibility: { eligible: false, refusal: null } }),
      record => ({ ...record, application_state: 'enabled' }),
      record => ({ ...record, actor: '' }),
      record => ({ ...record, created_at: 'not-a-date' }),
      record => ({ ...record, unexpected_field: true }),
    ]
    for (const mutate of mutations) {
      const { root, store } = await setup()
      const saved = await store.save({
        kind: 'new', target_suite: 'phase0', actor: 'qa-operator',
        definition: { ...phase0Definition(), case_id: 'P0-envelope' },
      })
      const path = join(root, 'state', 'evaluation-drafts', `${saved.draft_id}.json`)
      const record = JSON.parse(await readFile(path, 'utf8'))
      await writeFile(path, `${JSON.stringify(mutate(record))}\n`)
      await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
    }

    const mismatch = await setup()
    const saved = await mismatch.store.save({
      kind: 'new', target_suite: 'phase0', actor: 'qa-operator',
      definition: { ...phase0Definition(), case_id: 'P0-filename' },
    })
    const root = join(mismatch.root, 'state', 'evaluation-drafts')
    await rename(join(root, `${saved.draft_id}.json`), join(root, 'different-name.json'))
    await expect(mismatch.store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })

    const editIdentity = await setup()
    const edit = await editIdentity.store.save({
      kind: 'edit', base_case_id: phase0Definition().case_id,
      expected_base_digest: definitionDigest(phase0Definition()),
      definition: phase0Definition(), actor: 'qa-operator',
    })
    const editPath = join(editIdentity.root, 'state', 'evaluation-drafts', `${edit.draft_id}.json`)
    const editRecord = JSON.parse(await readFile(editPath, 'utf8'))
    await writeFile(editPath, `${JSON.stringify({ ...editRecord, base_case_id: 'P0-forged-base' })}\n`)
    await expect(editIdentity.store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })

  it('fails closed for corrupt supersession graphs and invalid legacy identities', async () => {
    const expectGraphFailure = async mutate => {
      const { root, store } = await setup()
      const first = await store.save({
        kind: 'new', target_suite: 'phase0', actor: 'qa-operator',
        definition: { ...phase0Definition(), case_id: 'P0-graph' },
      })
      const second = await store.save({
        kind: 'new', target_suite: 'phase0', actor: 'qa-operator', supersedes_draft_id: first.draft_id,
        definition: { ...phase0Definition(), case_id: 'P0-graph', query: 'successor' },
      })
      const draftRoot = join(root, 'state', 'evaluation-drafts')
      const records = Object.fromEntries(await Promise.all([first, second].map(async saved => [
        saved.draft_id, JSON.parse(await readFile(join(draftRoot, `${saved.draft_id}.json`), 'utf8')),
      ])))
      await mutate({ draftRoot, first: records[first.draft_id], second: records[second.draft_id] })
      await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
    }

    await expectGraphFailure(async ({ draftRoot, first, second }) => {
      await writeFile(join(draftRoot, `${first.draft_id}.json`), `${JSON.stringify({ ...first, supersedes_draft_id: second.draft_id })}\n`)
    })
    await expectGraphFailure(async ({ draftRoot, first, second }) => {
      await writeFile(join(draftRoot, `${second.draft_id}.json`), `${JSON.stringify({ ...second, supersedes_draft_id: 'missing-draft' })}\n`)
    })
    await expectGraphFailure(async ({ draftRoot, first, second }) => {
      await writeFile(join(draftRoot, 'draft-fork.json'), `${JSON.stringify({ ...second, draft_id: 'draft-fork' })}\n`)
    })
    await expectGraphFailure(async ({ draftRoot, first }) => {
      await writeFile(join(draftRoot, 'draft-duplicate.json'), `${JSON.stringify(first)}\n`)
    })
    await expectGraphFailure(async ({ draftRoot, first, second }) => {
      const definition = { ...second.definition, case_id: 'P0-other-series' }
      await writeFile(join(draftRoot, `${second.draft_id}.json`), `${JSON.stringify({
        ...second, case_id: definition.case_id, definition,
        definition_digest: definitionDigest(definition), series_id: 'new:phase0:P0-other-series',
      })}\n`)
    })
    await expectGraphFailure(async ({ draftRoot, first }) => {
      await writeFile(join(draftRoot, 'draft-other-tip.json'), `${JSON.stringify({ ...first, draft_id: 'draft-other-tip', created_at: '2026-08-05T10:00:09.000Z' })}\n`)
    })
    const legacy = await setup()
    const draftRoot = join(legacy.root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await writeFile(join(draftRoot, 'legacy-invalid.json'), `${JSON.stringify({
      schema_version: 1, draft_id: 'legacy-invalid', case_id: '', suite: 'golden',
      enabled: true, created_at: 'not-a-date',
    })}\n`)
    await expect(legacy.store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })

  it('sanitizes schema-v2 provenance fields from inspectable legacy records', async () => {
    const { root, store } = await setup()
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await writeFile(join(draftRoot, 'legacy-forged.json'), `${JSON.stringify(legacyDraft(
      'legacy-forged', '2026-08-04T10:00:00.000Z', {
        supersedes_draft_id: 'legacy-other', series_id: 'new:phase45:forged',
        legacy_source_draft_id: 'legacy-other', definition_schema_version: 1,
        definition: phase45Definition(), definition_digest: definitionDigest(phase45Definition()),
        completeness: 'complete', replay_eligibility: { eligible: true, refusal: null },
        kind: 'new', target_suite: 'phase45', base_case_id: 'forged',
        base_case_digest: `sha256:${'0'.repeat(64)}`,
      },
    ))}\n`)

    const [legacy] = await store.list()
    expect(legacy).toMatchObject({
      draft_id: 'legacy-forged', kind: 'edit', target_suite: 'phase0',
      series_id: 'edit:phase0:P0-document-object', completeness: 'legacy-incomplete', is_latest: true,
    })
    expect(legacy).not.toHaveProperty('supersedes_draft_id')
    expect(legacy).not.toHaveProperty('legacy_source_draft_id')
    expect(legacy).not.toHaveProperty('definition')
    expect(legacy).not.toHaveProperty('definition_digest')
    expect(legacy).not.toHaveProperty('base_case_digest')
  })

  it('rejects an unlinked first schema-v2 root alongside legacy revisions in the same series', async () => {
    const { root, store } = await setup()
    await store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()),
      definition: phase0Definition(), actor: 'qa-operator',
    })
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await writeFile(join(draftRoot, 'legacy-root.json'), `${JSON.stringify(
      legacyDraft('legacy-root', '2026-08-04T10:00:00.000Z'),
    )}\n`)

    await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })

  it('requires the first schema-v2 revision to supersede the deterministic latest legacy root', async () => {
    const { root, store } = await setup()
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await writeFile(join(draftRoot, 'legacy-old.json'), `${JSON.stringify(
      legacyDraft('legacy-old', '2026-08-03T10:00:00.000Z'),
    )}\n`)
    await store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()), supersedes_draft_id: 'legacy-old',
      definition: phase0Definition(), actor: 'qa-operator',
    })
    await writeFile(join(draftRoot, 'legacy-latest.json'), `${JSON.stringify(
      legacyDraft('legacy-latest', '2026-08-04T10:00:00.000Z'),
    )}\n`)

    await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })

  it('requires exact legacy-source provenance on a schema-v2 bridge from a legacy predecessor', async () => {
    const { root, store } = await setup()
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await writeFile(join(draftRoot, 'legacy-root.json'), `${JSON.stringify(
      legacyDraft('legacy-root', '2026-08-04T10:00:00.000Z'),
    )}\n`)
    const bridge = await store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()), supersedes_draft_id: 'legacy-root',
      definition: phase0Definition(), actor: 'qa-operator',
    })
    const bridgePath = join(draftRoot, `${bridge.draft_id}.json`)
    const record = JSON.parse(await readFile(bridgePath, 'utf8'))
    const { legacy_source_draft_id: omitted, ...withoutLegacySource } = record
    expect(omitted).toBe('legacy-root')
    await writeFile(bridgePath, `${JSON.stringify(withoutLegacySource)}\n`)

    await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })

  it('forbids legacy-source provenance when the predecessor is schema-v2', async () => {
    const { root, store } = await setup()
    const first = await store.save({
      kind: 'new', target_suite: 'phase0', actor: 'qa-operator',
      definition: { ...phase0Definition(), case_id: 'P0-v2-chain' },
    })
    const second = await store.save({
      kind: 'new', target_suite: 'phase0', actor: 'qa-operator', supersedes_draft_id: first.draft_id,
      definition: { ...first.definition, query: 'schema-v2 successor' },
    })
    const path = join(root, 'state', 'evaluation-drafts', `${second.draft_id}.json`)
    const record = JSON.parse(await readFile(path, 'utf8'))
    await writeFile(path, `${JSON.stringify({ ...record, legacy_source_draft_id: first.draft_id })}\n`)

    await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })

  it('rejects symlinked and unexpected-type draft entries without reading outside the state root', async () => {
    const escaped = await setup()
    const draftRoot = join(escaped.root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    const outside = join(escaped.root, 'outside.json')
    await writeFile(outside, `${JSON.stringify({
      schema_version: 1, draft_id: 'outside', case_id: 'P0-outside', suite: 'phase0',
      enabled: false, created_at: '2026-08-04T10:00:00.000Z',
    })}\n`)
    await symlink(outside, join(draftRoot, 'outside.json'))
    await expect(escaped.store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })

    const unexpected = await setup()
    const unexpectedRoot = join(unexpected.root, 'state', 'evaluation-drafts')
    await mkdir(join(unexpectedRoot, 'directory.json'), { recursive: true })
    await expect(unexpected.store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
  })

  it('rejects an evaluation-drafts root symlink for both reads and writes', async () => {
    const readable = await setup()
    const outsideRead = join(readable.root, 'outside-read')
    await mkdir(outsideRead)
    await symlink(outsideRead, join(readable.root, 'state', 'evaluation-drafts'))
    await expect(readable.store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })

    const writable = await setup()
    const outsideWrite = join(writable.root, 'outside-write')
    await mkdir(outsideWrite)
    await symlink(outsideWrite, join(writable.root, 'state', 'evaluation-drafts'))
    await expect(writable.store.save({
      kind: 'new', target_suite: 'phase0', actor: 'qa-operator',
      definition: { ...phase0Definition(), case_id: 'P0-root-symlink' },
    })).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
    expect(await readdir(outsideWrite)).toEqual([])
  })

  it('reconciles one stable Activity event after a durable draft write fails before journaling', async () => {
    const root = await mkdtemp(join(tmpdir(), 'evaluation-draft-activity-'))
    roots.push(root)
    const stateRoot = join(root, 'state')
    await mkdir(stateRoot, { recursive: true })
    const journal = createJourneyJournal(join(stateRoot, 'journal'), { now: () => '2026-08-05T10:00:05.000Z' })
    let failAfterWrite = true
    const store = createEvaluationDraftStore({
      stateRoot, catalog: makeCatalog(), identity: () => 'draft-activity',
      now: () => '2026-08-05T10:00:01.000Z', persistActivity: journal.append,
      afterDraftPersisted: async () => {
        if (!failAfterWrite) return
        failAfterWrite = false
        throw new Error('injected after durable draft write')
      },
    })
    const body = {
      kind: 'new', target_suite: 'phase45', actor: 'qa-operator',
      definition: { ...phase45Definition(), case_id: 'XF-activity-draft' },
    }

    await expect(store.save(body)).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })
    expect(await store.list()).toHaveLength(1)
    expect(await journal.read()).toEqual([])

    const recovered = await store.save(body)
    const repeated = await store.save(body)
    expect(recovered.draft_id).toBe('draft-activity')
    expect(repeated.draft_id).toBe(recovered.draft_id)
    expect(await store.list()).toHaveLength(1)
    expect(await journal.read()).toEqual([
      expect.objectContaining({
        event_id: 'journey:evaluation-draft:draft-activity', type: 'evaluation.draft.saved',
        actor: 'qa-operator', artifact_id: 'draft-activity',
        artifact_digest: recovered.definition_digest, application_state: 'not-enabled',
      }),
    ])

    await expect(store.save({ ...body, definition: { ...body.definition, query: 'conflicting retry' } }))
      .rejects.toMatchObject({ code: 'DRAFT_SUPERSESSION_STALE', statusCode: 409 })
    expect(await store.list()).toHaveLength(1)
    expect(await journal.read()).toHaveLength(1)
  })

  it('reconciles predecessor Activity before writing a successor and keeps retries idempotent', async () => {
    const journalRoot = await mkdtemp(join(tmpdir(), 'evaluation-draft-predecessor-activity-'))
    roots.push(journalRoot)
    const journal = createJourneyJournal(join(journalRoot, 'journal'), { now: () => '2026-08-05T10:00:09.000Z' })
    let predecessorFailures = 2
    const persistActivity = async effect => {
      if (effect.event_id === 'journey:evaluation-draft:draft-a' && predecessorFailures > 0) {
        predecessorFailures -= 1
        throw new Error('injected predecessor Activity failure')
      }
      return journal.append(effect)
    }
    const { store } = await setup({
      identities: ['draft-a', 'draft-b'],
      storeOptions: { persistActivity, now: () => '2026-08-05T10:00:01.000Z' },
    })
    const firstBody = {
      kind: 'new', target_suite: 'phase45', actor: 'qa-operator',
      definition: { ...phase45Definition(), case_id: 'XF-predecessor-activity' },
    }

    await expect(store.save(firstBody)).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    const [first] = await store.list()
    expect(first.draft_id).toBe('draft-a')
    expect(await journal.read()).toEqual([])

    const secondBody = {
      ...firstBody, supersedes_draft_id: first.draft_id,
      definition: { ...firstBody.definition, query: 'successor query' },
    }
    await expect(store.save(secondBody)).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    expect((await store.list()).map(record => record.draft_id)).toEqual(['draft-a'])
    expect(await journal.read()).toEqual([])

    const second = await store.save(secondBody)
    const repeated = await store.save(secondBody)
    expect(repeated.draft_id).toBe(second.draft_id)
    expect((await store.list()).map(record => record.draft_id)).toEqual(['draft-a', 'draft-b'])
    expect((await journal.read()).map(event => event.event_id)).toEqual([
      'journey:evaluation-draft:draft-a', 'journey:evaluation-draft:draft-b',
    ])

    await expect(store.save({ ...secondBody, definition: { ...secondBody.definition, query: 'stale fork' } }))
      .rejects.toMatchObject({ code: 'DRAFT_SUPERSESSION_STALE', statusCode: 409 })
    expect(await store.list()).toHaveLength(2)
    expect(await journal.read()).toHaveLength(2)
  })

  it('uses the governed catalog read boundary without changing either suite file', async () => {
    const root = await mkdtemp(join(tmpdir(), 'evaluation-draft-governed-'))
    roots.push(root)
    const caseRoot = join(root, 'cases')
    await mkdir(caseRoot, { recursive: true })
    await Promise.all([
      writeSuite(root, 'phase0', [phase0Definition()]),
      writeSuite(root, 'phase45', [phase45Definition()]),
    ])
    const before = await Promise.all(['phase0.json', 'phase45.json'].map(name => digestFile(join(caseRoot, name))))
    const catalog = createEvaluationCatalog({ caseRoot, knowledgeRoot: join(root, 'knowledge'), evaluationRoot: join(root, 'runs') })
    const store = createEvaluationDraftStore({
      stateRoot: join(root, 'state'), catalog, identity: () => 'draft-integrated',
      now: () => '2026-08-05T10:00:00.000Z',
    })

    await store.save({
      kind: 'new', target_suite: 'phase45', actor: 'qa-operator',
      definition: { ...phase45Definition(), case_id: 'XF-integrated-new' },
    })

    expect(await Promise.all(['phase0.json', 'phase45.json'].map(name => digestFile(join(caseRoot, name))))).toEqual(before)
  })

  it('chooses one deterministic latest revision when legacy roots predate supersession metadata', async () => {
    const { root, store } = await setup()
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    const legacy = (draftId, createdAt, query) => ({
      schema_version: 1, draft_id: draftId, case_id: 'P0-document-object', suite: 'phase0',
      query, enabled: false, application_state: 'not-enabled', created_at: createdAt,
    })
    await Promise.all([
      writeFile(join(draftRoot, 'legacy-old.json'), `${JSON.stringify(legacy('legacy-old', '2026-08-03T10:00:00.000Z', 'old'))}\n`),
      writeFile(join(draftRoot, 'legacy-newest.json'), `${JSON.stringify(legacy('legacy-newest', '2026-08-04T10:00:00.000Z', 'newest'))}\n`),
    ])

    const listed = await store.list()
    expect(listed.filter(record => record.is_latest).map(record => record.draft_id)).toEqual(['legacy-newest'])
    await expect(store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()), supersedes_draft_id: 'legacy-old',
      definition: phase0Definition(), actor: 'qa-operator',
    })).rejects.toMatchObject({
      code: 'DRAFT_SUPERSESSION_STALE', details: { latest_draft_id: 'legacy-newest' },
    })
  })

  it('keeps a schema-v2 bridge latest when its legacy predecessor has a future audit timestamp', async () => {
    const { root, store } = await setup()
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await writeFile(join(draftRoot, 'legacy-future.json'), `${JSON.stringify(
      legacyDraft('legacy-future', '2036-08-04T10:00:00.000Z'),
    )}\n`)

    const saved = await store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()), supersedes_draft_id: 'legacy-future',
      definition: phase0Definition(), actor: 'qa-operator',
    })

    expect(saved.is_latest).toBe(true)
    expect(await store.get(saved.draft_id)).toMatchObject({ draft_id: saved.draft_id, is_latest: true })
    expect((await store.list()).filter(record => record.is_latest).map(record => record.draft_id))
      .toEqual([saved.draft_id])
  })

  it('uses the unique schema-v2 tip after bridging equal-timestamp legacy roots', async () => {
    const timestamp = '2026-08-05T10:00:00.000Z'
    const { root, store } = await setup({ storeOptions: { now: () => timestamp } })
    const draftRoot = join(root, 'state', 'evaluation-drafts')
    await mkdir(draftRoot, { recursive: true })
    await Promise.all([
      writeFile(join(draftRoot, 'legacy-a.json'), `${JSON.stringify(legacyDraft('legacy-a', timestamp))}\n`),
      writeFile(join(draftRoot, 'legacy-z.json'), `${JSON.stringify(legacyDraft('legacy-z', timestamp))}\n`),
    ])

    expect((await store.list()).find(record => record.is_latest)?.draft_id).toBe('legacy-z')
    const saved = await store.save({
      kind: 'edit', base_case_id: 'P0-document-object',
      expected_base_digest: definitionDigest(phase0Definition()), supersedes_draft_id: 'legacy-z',
      definition: phase0Definition(), actor: 'qa-operator',
    })

    expect(saved.is_latest).toBe(true)
    expect(await store.get(saved.draft_id)).toMatchObject({ draft_id: saved.draft_id, is_latest: true })
    expect((await store.list()).filter(record => record.is_latest).map(record => record.draft_id))
      .toEqual([saved.draft_id])
  })

  it('validates the complete candidate graph before writing a draft or its Activity event', async () => {
    const activity = []
    const { root, store } = await setup({
      storeOptions: {
        now: () => 'not-a-canonical-timestamp',
        persistActivity: async effect => { activity.push(effect) },
      },
    })

    await expect(store.save({
      kind: 'new', target_suite: 'phase0', actor: 'qa-operator',
      definition: { ...phase0Definition(), case_id: 'P0-invalid-candidate' },
    })).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED', statusCode: 500 })

    const draftRoot = join(root, 'state', 'evaluation-drafts')
    const entries = await readdir(draftRoot, { recursive: true })
    expect(entries.filter(name => name.endsWith('.json'))).toEqual([])
    expect(activity).toEqual([])
  })
})
