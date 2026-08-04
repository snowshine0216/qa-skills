import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createEvaluationCatalog } from '../lib/evaluationCatalog.mjs'

const fixtureRoot = resolve(import.meta.dirname, 'fixtures', 'knowledge-ops')
const roots = []
const setup = async () => {
  const root = await mkdtemp(join(tmpdir(), 'evaluation-catalog-'))
  roots.push(root)
  await Promise.all([
    cp(join(fixtureRoot, 'evaluation'), join(root, 'cases'), { recursive: true }),
    cp(join(fixtureRoot, 'knowledge'), join(root, 'knowledge'), { recursive: true }),
    mkdir(join(root, 'state'), { recursive: true }),
  ])
  return {
    root,
    catalog: createEvaluationCatalog({ caseRoot: join(root, 'cases'), knowledgeRoot: join(root, 'knowledge'), evaluationRoot: join(root, 'runs'), stateRoot: join(root, 'state'), now: () => '2026-08-04T09:00:00.000Z', identity: () => 'draft-001' }),
  }
}
const digest = async path => createHash('sha256').update(await readFile(path)).digest('hex')

afterEach(() => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('evaluation catalog', () => {
  it('summarizes all four accepted suites without a selection dropdown', async () => {
    const { catalog } = await setup()
    const result = await catalog.list()
    expect(result.suites.map(suite => suite.id)).toEqual(['all', 'phase0', 'phase45', 'golden'])
    expect(result.suites).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'phase0', dataset: 'knowledge/inventory/artifacts.json', case_count: 1, purpose: expect.any(String), gates: expect.any(Object) }),
      expect.objectContaining({ id: 'phase45', dataset: 'knowledge/cross-functional/', case_count: 1 }),
      expect.objectContaining({ id: 'golden', dataset: 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/BCVE-6124/', case_count: 1 }),
    ]))
  })

  it('exposes query dataset expected result cutoff gates and exact JSON reference in every row', async () => {
    const { catalog } = await setup()
    const rows = (await catalog.list()).cases
    expect(rows).toHaveLength(3)
    expect(rows.find(row => row.case_id === 'P0-document-object')).toMatchObject({
      suite: 'phase0', query: expect.stringContaining('document'), expected_result: expect.stringContaining('session-aware'),
      dataset: 'knowledge/inventory/artifacts.json', cutoff: 50, gates: { required_recall: 1, hard_negative_count: 0 }, json_reference: expect.objectContaining({ label: 'evaluation/phase0.json' }),
    })
  })

  it('builds the exact phase 4.5 dossier with actual positive and negative source bodies', async () => {
    const { catalog } = await setup()
    const dossier = await catalog.dossier('XF-BCIN-8211-error-dismiss')
    expect(dossier).toMatchObject({
      suite: 'phase45', cutoff: 100,
      required_positive_references: [expect.objectContaining({ artifact_id: 'xf:error-dismiss', source: 'knowledge/cross-functional/error-dismiss.md' })],
      hard_negative_references: [expect.objectContaining({ artifact_id: 'xf:upload-security', source: 'knowledge/cross-functional/upload-security-recovery.md' })],
      snapshots: expect.any(Object), latest_result: null,
    })
    expect(dossier.required_positive_references[0].content).toContain('## Pattern')
    expect(dossier.hard_negative_references[0].content).toContain('## Acceptance')
    expect(JSON.stringify(dossier)).not.toMatch(/Evaluation role|Why here|must not be retrieved/)
  })

  it('includes every golden JSON/component reference and candidate obligations', async () => {
    const { catalog } = await setup()
    const dossier = await catalog.dossier('GOLDEN-BCVE-6124')
    expect(dossier.json_reference.label).toBe('evaluation/golden.json')
    expect(dossier.component_references.map(reference => reference.label)).toEqual([
      'reference-plan.md', 'coverage-obligations.json', 'source-hierarchy.json',
    ])
    expect(dossier.expected_result).toContain('traceable')
  })

  it('registers exact readable JSON and knowledge references', async () => {
    const { catalog } = await setup()
    const entries = await catalog.referenceEntries()
    expect(entries.map(entry => entry.label)).toEqual(expect.arrayContaining([
      'evaluation/phase0.json', 'evaluation/phase45.json', 'evaluation/golden.json',
      'knowledge/cross-functional/error-dismiss.md', 'knowledge/cross-functional/upload-security-recovery.md',
    ]))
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
