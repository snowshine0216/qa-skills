import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { createEvaluationCatalog } from '../lib/evaluationCatalog.mjs'
import { createEvaluationDraftStore } from '../lib/evaluationDraftStore.mjs'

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
const setup = async ({ catalog = makeCatalog(), identities = ['draft-001', 'draft-002', 'draft-003'] } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'evaluation-draft-store-'))
  roots.push(root)
  await mkdir(join(root, 'state'), { recursive: true })
  let index = 0
  return {
    root,
    store: createEvaluationDraftStore({
      stateRoot: join(root, 'state'), catalog,
      now: () => `2026-08-05T10:00:0${index}.000Z`, identity: () => identities[index++],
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
})
