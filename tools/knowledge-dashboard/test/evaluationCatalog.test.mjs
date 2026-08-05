import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createEvaluationCatalog } from '../lib/evaluationCatalog.mjs'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const fixtureRoot = resolve(import.meta.dirname, 'fixtures', 'knowledge-ops')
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
const writeSuite = (root, suite, cases) => writeFile(
  join(root, 'cases', `${suite}.json`),
  `${JSON.stringify({ schema_version: 1, suite, cases }, null, 2)}\n`,
)
const setup = async ({ phase0 = [phase0Definition()], phase45 = [phase45Definition()] } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'evaluation-catalog-'))
  roots.push(root)
  await Promise.all([
    cp(join(fixtureRoot, 'evaluation'), join(root, 'cases'), { recursive: true }),
    cp(join(fixtureRoot, 'knowledge'), join(root, 'knowledge'), { recursive: true }),
    mkdir(join(root, 'state'), { recursive: true }),
  ])
  await Promise.all([writeSuite(root, 'phase0', phase0), writeSuite(root, 'phase45', phase45)])
  return {
    root,
    catalog: createEvaluationCatalog({ caseRoot: join(root, 'cases'), knowledgeRoot: join(root, 'knowledge'), evaluationRoot: join(root, 'runs'), stateRoot: join(root, 'state'), now: () => '2026-08-04T09:00:00.000Z', identity: () => 'draft-001' }),
  }
}
const digest = async path => createHash('sha256').update(await readFile(path)).digest('hex')

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('evaluation catalog', () => {
  it('summarizes retrieval-only suites without exposing Golden as an evaluation', async () => {
    const { catalog } = await setup()
    const result = await catalog.list()
    expect(result.suites.map(suite => suite.id)).toEqual(['retrieval-all', 'phase0', 'phase45'])
    expect(result.suites).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'phase0', dataset: 'knowledge/inventory/artifacts.json', case_count: 1, purpose: expect.any(String), gates: expect.any(Object) }),
      expect.objectContaining({ id: 'phase45', dataset: 'knowledge/cross-functional/', case_count: 1 }),
    ]))
    expect(JSON.stringify(result)).not.toContain('GOLDEN-BCVE-6124')
  })

  it('keeps the complete canonical Phase 0 definition separate from derived display metadata', async () => {
    const { catalog } = await setup()
    const rows = (await catalog.list()).cases
    expect(rows).toHaveLength(2)
    const row = rows.find(item => item.case_id === 'P0-document-object')
    expect(row).toMatchObject({
      case_id: 'P0-document-object', suite: 'phase0',
      definition: phase0Definition(), definition_digest: definitionDigest(phase0Definition()),
      display: {
        suite_label: 'Phase 0', purpose: 'Feature-purpose and source-family retrieval',
        query: 'microstrategy document prompt layout', expected_result: 'Retrieve document-specific knowledge.',
        dataset: 'knowledge/inventory/artifacts.json', cutoff: 5, gates: { recall: 1, precision: 1, ndcg: 1 },
        snapshots: { as_of: '2026-08-03T00:00:00.000Z', source_snapshot_id: 'source-26.08-v1', knowledge_snapshot_id: 'knowledge-26.08-v1' },
        json_reference: expect.objectContaining({ label: 'evaluation/phase0.json' }),
      },
      query: 'microstrategy document prompt layout', expected_result: 'Retrieve document-specific knowledge.',
      dataset: 'knowledge/inventory/artifacts.json', cutoff: 5,
      required_positives: ['domain:session-filtering'], hard_negatives: ['xf:upload-security'],
    })
    row.gates.recall = 0.25
    expect(row.definition.gates.recall).toBe(1)
  })

  it('preserves Phase 4.5 projection fields and adds detail-only source evidence without mutating the definition', async () => {
    const { catalog } = await setup()
    const dossier = await catalog.dossier('XF-BCIN-8211-error-dismiss')
    expect(dossier).toMatchObject({
      suite: 'phase45', definition: phase45Definition(),
      definition_digest: definitionDigest(phase45Definition()),
      dossier: {
        required_positive_references: [expect.objectContaining({ artifact_id: 'xf:error-dismiss', source: 'knowledge/cross-functional/error-dismiss.md' })],
        hard_negative_references: [expect.objectContaining({ artifact_id: 'xf:upload-security', source: 'knowledge/cross-functional/upload-security-recovery.md' })],
        latest_result: null,
      },
    })
    expect(dossier.dossier.required_positive_references[0].content).toContain('## Pattern')
    expect(dossier.dossier.hard_negative_references[0].content).toContain('## Acceptance')
    expect(JSON.stringify(dossier)).not.toMatch(/Evaluation role|Why here|must not be retrieved/)
  })

  it('does not expose Golden through retrieval-case detail', async () => {
    const { catalog } = await setup()
    await expect(catalog.dossier('GOLDEN-BCVE-6124')).rejects.toThrow(/Unknown evaluation case/)
  })

  it('registers exact readable JSON and knowledge references', async () => {
    const { catalog } = await setup()
    const entries = await catalog.referenceEntries()
    expect(entries.map(entry => entry.label)).toEqual(expect.arrayContaining([
      'evaluation/phase0.json', 'evaluation/phase45.json',
      'knowledge/cross-functional/error-dismiss.md', 'knowledge/cross-functional/upload-security-recovery.md',
    ]))
    expect(entries.map(entry => entry.label)).not.toContain('evaluation/golden.json')
  })

  it('rejects a cross-suite case-ID collision instead of selecting by file or suite order', async () => {
    const colliding = { ...phase45Definition(), case_id: phase0Definition().case_id }
    const { catalog } = await setup({ phase45: [colliding] })
    await expect(catalog.list()).rejects.toMatchObject({
      code: 'EVALUATION_CASE_ID_COLLISION', statusCode: 409,
      message: 'Evaluation case ID "P0-document-object" exists in both phase0 and phase45',
    })
    await expect(catalog.dossier('P0-document-object')).rejects.toMatchObject({ code: 'EVALUATION_CASE_ID_COLLISION' })
  })

  it('accepts the complete governed Phase 0 and Phase 4.5 corpus without losing fields', async () => {
    const caseRoot = resolve(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases')
    const catalog = createEvaluationCatalog({ caseRoot, knowledgeRoot: resolve(repoRoot, 'knowledge'), evaluationRoot: '/absent', stateRoot: '/absent-state', repoRoot })
    const listed = await catalog.list()
    const sourceCases = (await Promise.all(['phase0', 'phase45'].map(async suite => {
      const source = JSON.parse(await readFile(join(caseRoot, `${suite}-retrieval.json`), 'utf8'))
      return source.cases.map(definition => ({ suite, definition }))
    }))).flat()
    expect(listed.cases.map(({ suite, definition }) => ({ suite, definition }))).toEqual(sourceCases)
  })

  it('validates exact draft fields and writes a disabled draft without mutating governed JSON', async () => {
    const { root, catalog } = await setup()
    const governed = join(root, 'cases', 'phase45.json')
    const before = await digest(governed)
    const draft = await catalog.saveDraft({
      case_id: 'XF-new-recovery', suite: 'phase45', query: 'How should a retry recover?', dataset: 'knowledge/cross-functional/',
      expected_result: 'Return the approved recovery pattern.', required_positives: ['xf:error-dismiss'], hard_negatives: ['xf:upload-security'], gates: { required_recall: 1, hard_negative_count: 0 },
    })
    expect(draft).toMatchObject({ draft_id: 'draft-001', application_state: 'not-enabled', enabled: false })
    expect(await digest(governed)).toBe(before)
    await expect(stat(join(root, 'state', 'evaluation-drafts', 'draft-001.json'))).resolves.toBeDefined()
  })

  it.each([
    [{}, 'case_id'],
    [{ case_id: 'x', suite: 'phase45', query: '', dataset: 'd', expected_result: 'e', required_positives: [], hard_negatives: [], gates: {} }, 'query'],
    [{ case_id: 'x', suite: 'other', query: 'q', dataset: 'd', expected_result: 'e', required_positives: [], hard_negatives: [], gates: {} }, 'suite'],
  ])('rejects incomplete or unsupported drafts', async (body, field) => {
    const { catalog } = await setup()
    await expect(catalog.saveDraft(body)).rejects.toThrow(new RegExp(field, 'i'))
  })
})
