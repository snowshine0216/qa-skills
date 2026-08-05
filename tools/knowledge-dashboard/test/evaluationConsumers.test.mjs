import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { normalizeEvaluationCaseDefinition } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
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
    const editHtml = renderModal(state)
    expect(editHtml).toMatch(/id="eval-draft-case_id"[^>]*readonly/)
    expect(editHtml).toContain('knowledge/inventory/artifacts.json')
    expect(editHtml).not.toContain('id="eval-draft-dataset"')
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

  it('starts new cases from neutral suite templates and blocks incomplete saves', async () => {
    const catalog = await createCatalog().list()
    for (const suite of ['phase0', 'phase45']) {
      const saveEvaluationDraft = vi.fn(async body => ({
        draft_id: `draft-${suite}`, case_id: body.definition.case_id, enabled: false,
      }))
      let state = { evaluationCatalog: catalog, modalStack: [], error: '', errorSource: '' }
      const controller = createSupportModalController({
        api: { saveEvaluationDraft }, getState: () => state, setState: next => { state = next },
        draw: vi.fn(), activateModal: vi.fn(), document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
      })
      controller.showEvaluationDraft({ id: 'add-evaluation-case' })
      if (suite === 'phase45') controller.updateEvaluationDraft('suite', suite)
      const initial = state.modalStack.at(-1)
      expect(initial.canSave).toBe(false)
      expect(initial.draft).toMatchObject({ case_id: '', query: '', expected_result: '', required_positives: '', hard_negatives: '' })
      expect(initial.draft.advanced).not.toContain('P0-document-object')
      expect(initial.draft.advanced).not.toContain('XF-BCIN-8211-error-dismiss')
      expect(initial.draft.advanced).not.toContain('knowledge:document')
      expect(initial.draft.advanced).not.toContain('xf:error-dismiss')
      await controller.saveEvaluationDraft()
      expect(saveEvaluationDraft).not.toHaveBeenCalled()
    }
  })

  it('saves complete neutral Phase 0 and Phase 4.5 definitions as inactive drafts', async () => {
    const catalog = await createCatalog().list()
    for (const suite of ['phase0', 'phase45']) {
      const saveEvaluationDraft = vi.fn(async body => ({
        draft_id: `draft-${suite}`, case_id: body.definition.case_id, enabled: false,
      }))
      let state = { evaluationCatalog: catalog, modalStack: [], error: '', errorSource: '' }
      const controller = createSupportModalController({
        api: { saveEvaluationDraft }, getState: () => state, setState: next => { state = next },
        draw: vi.fn(), activateModal: vi.fn(), document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
      })
      controller.showEvaluationDraft({ id: 'add-evaluation-case' })
      if (suite === 'phase45') controller.updateEvaluationDraft('suite', suite)
      controller.updateEvaluationDraft('case_id', suite === 'phase0' ? 'P0-new-browser' : 'XF-new-browser')
      controller.updateEvaluationDraft('query', `${suite} complete browser query`)
      controller.updateEvaluationDraft('expected_result', `${suite} expected retrieval behavior`)
      controller.updateEvaluationDraft('required_positives', `${suite}:positive`)
      controller.updateEvaluationDraft('hard_negatives', `${suite}:negative`)
      const complete = {
        ...JSON.parse(state.modalStack.at(-1).draft.advanced),
        evidence_fixture: `${suite} neutral operator fixture`, required_negatives: `${suite} negative must not rank`,
        primary_assertion: `${suite} positive is selected`, as_of: '2026-08-05T00:00:00.000Z',
        source_snapshot_id: 'source-new-v1', knowledge_snapshot_id: 'knowledge-new-v1', limit: 10,
        fixtures: [
          { artifact_id: `${suite}:positive`, label: 'positive', search_text: `${suite} complete browser query` },
          { artifact_id: `${suite}:negative`, label: 'negative', search_text: 'unrelated evidence' },
        ],
      }
      controller.updateEvaluationDraft('advanced', JSON.stringify(complete, null, 2))
      expect(state.modalStack.at(-1).canSave).toBe(true)

      const modalHtml = renderModal(state)
      expect(modalHtml).toContain('Advanced evaluator JSON')
      expect(modalHtml).not.toContain('Golden plans')
      expect(modalHtml).not.toContain('id="eval-draft-dataset"')
      await controller.saveEvaluationDraft()

      const request = saveEvaluationDraft.mock.calls[0][0]
      expect(request).toMatchObject({ kind: 'new', target_suite: suite, actor: 'local-operator' })
      expect(() => normalizeEvaluationCaseDefinition(suite, request.definition)).not.toThrow()
      expect(request.definition.case_id).toBe(suite === 'phase0' ? 'P0-new-browser' : 'XF-new-browser')
      expect(state.modalStack.at(-1).saved).toMatchObject({ enabled: false })
    }
  })
})
