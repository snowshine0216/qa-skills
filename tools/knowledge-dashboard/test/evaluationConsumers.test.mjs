import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createEvaluationCatalog } from '../lib/evaluationCatalog.mjs'
import { createSupportModalController } from '../static/supportModalController.js'
import { evaluation } from '../static/renderEvaluation.js'
import { renderModal } from '../static/renderModal.js'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const createCatalog = () => createEvaluationCatalog({
  caseRoot: resolve(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases'),
  knowledgeRoot: resolve(repoRoot, 'knowledge'),
  evaluationRoot: resolve(repoRoot, 'output', 'absent-evaluation-consumer'),
  stateRoot: resolve(repoRoot, 'output', 'absent-evaluation-consumer-state'),
})

describe('evaluation catalog consumers', () => {
  it('renders current list, detail, and draft initialization from canonical catalog records', async () => {
    const catalog = await createCatalog().list()
    const row = catalog.cases.find(item => item.case_id === 'P0-document-object')
    const detail = await createCatalog().dossier('XF-BCIN-8211-error-dismiss')

    const listHtml = evaluation({ evaluationCatalog: catalog, evaluationJob: null, evalRuns: [] })
    expect(listHtml).toContain('All retrieval')
    expect(listHtml).toContain('microstrategy document prompt layout')
    expect(listHtml).toContain('Retrieve document-specific knowledge.')
    expect(listHtml).not.toContain('undefined')

    const detailHtml = renderModal({ modalStack: [{ id: 'evaluation-case', dossier: detail }] })
    expect(detailHtml).toContain('recoverable error dialog dismiss re-entry loading')
    expect(detailHtml).toContain('Retrieve error-dialog dismissal and re-entry pattern.')
    expect(detailHtml).toContain('evaluation/phase45-retrieval.json')
    expect(detailHtml).not.toContain('undefined')

    let state = { evaluationCatalog: catalog, modalStack: [], error: '', errorSource: '' }
    const controller = createSupportModalController({
      api: {}, getState: () => state, setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(),
      document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
    })
    controller.showEvaluationDraft({ id: 'case-trigger' }, row.case_id)
    expect(state.modalStack.at(-1).draft).toMatchObject({
      case_id: 'P0-document-object', suite: 'phase0', query: 'microstrategy document prompt layout',
      dataset: 'knowledge/inventory/artifacts.json', expected_result: 'Retrieve document-specific knowledge.',
      required_positives: 'knowledge:document', hard_negatives: 'knowledge:dashboard',
      gates: JSON.stringify({ recall: 1, precision: 1, ndcg: 1 }, null, 2),
      base_case_id: row.case_id, base_case_digest: row.definition_digest,
      definition: row.definition,
    })
  })

  it('submits an exact edit union while preserving untouched evaluator fields', async () => {
    const catalog = await createCatalog().list()
    const row = catalog.cases.find(item => item.case_id === 'P0-document-object')
    const saveEvaluationDraft = vi.fn(async body => ({ draft_id: 'draft-001', case_id: body.definition.case_id }))
    let state = { evaluationCatalog: catalog, modalStack: [], error: '', errorSource: '' }
    const controller = createSupportModalController({
      api: { saveEvaluationDraft }, getState: () => state, setState: next => { state = next },
      draw: vi.fn(), activateModal: vi.fn(), document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
    })
    controller.showEvaluationDraft({ id: 'case-trigger' }, row.case_id)
    controller.updateEvaluationDraft('query', 'edited complete query')

    await controller.saveEvaluationDraft()

    expect(saveEvaluationDraft).toHaveBeenCalledWith({
      kind: 'edit', base_case_id: row.case_id, expected_base_digest: row.definition_digest,
      actor: 'local-operator',
      definition: {
        ...row.definition, query: 'edited complete query', required_behavior: row.definition.required_behavior,
        positives: row.definition.positives, negatives: row.definition.negatives, gates: row.definition.gates,
      },
    })
    expect(saveEvaluationDraft.mock.calls[0][0].definition).toMatchObject({
      fixtures: row.definition.fixtures, mutation_guard: row.definition.mutation_guard,
      required_facets: row.definition.required_facets, assert_selected_facets: row.definition.assert_selected_facets,
    })
  })
})
