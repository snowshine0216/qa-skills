import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { normalizeEvaluationCaseDefinition } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { createEvaluationCatalog } from '../lib/evaluationCatalog.mjs'
import { createEvaluationLifecycleController } from '../static/evaluationLifecycleController.js'
import { evaluation } from '../static/renderEvaluation.js'
import { renderModal } from '../static/renderModal.js'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const createCatalog = () => createEvaluationCatalog({
  caseRoot: resolve(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases'),
  knowledgeRoot: resolve(repoRoot, 'knowledge'),
  evaluationRoot: resolve(repoRoot, 'output', 'absent-evaluation-consumer'),
  stateRoot: resolve(repoRoot, 'output', 'absent-evaluation-consumer-state'),
})
const browserWindow = { scrollY: 0, requestAnimationFrame: operation => operation() }
const emptyCatalogApis = Object.freeze({
  evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
  evaluationPromotions: async () => ({ promotions: [] }),
})

describe('evaluation catalog consumers', () => {
  it('renders current list, detail, and draft initialization from canonical catalog records', async () => {
    const catalog = await createCatalog().list()
    const row = catalog.cases.find(item => item.case_id === 'P0-document-object')
    const detail = await createCatalog().dossier('XF-BCIN-8211-error-dismiss')

    const listHtml = evaluation({ evaluationCatalog: catalog, evaluationDrafts: [], evaluationJob: null, evalRuns: [] })
    expect(listHtml).toContain('All retrieval')
    expect(listHtml).toContain('microstrategy document prompt layout')
    expect(listHtml).toContain('Retrieve document-specific knowledge.')
    expect(listHtml).not.toContain('undefined')

    const detailHtml = renderModal({ modalStack: [{ id: 'evaluation-lifecycle', dossier: detail, drafts: [], replays: [], promotions: [] }] })
    expect(detailHtml).toContain('recoverable error dialog dismiss re-entry loading')
    expect(detailHtml).toContain('Retrieve error-dialog dismissal and re-entry pattern.')
    expect(detailHtml).toContain('evaluation/phase45-retrieval.json')
    expect(detailHtml).not.toContain('undefined')

    let state = { evaluationCatalog: catalog, modalStack: [], error: '', errorSource: '' }
    const controller = createEvaluationLifecycleController({
      api: {}, getState: () => state, setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(),
      document: { querySelector: vi.fn(() => null) }, window: browserWindow, randomUUID: () => 'instance-1',
    })
    controller.showDraft({ id: 'case-trigger' }, row.case_id)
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
    const saved = { draft_id: 'draft-001', case_id: row.case_id, base_case_id: row.case_id, target_suite: 'phase0' }
    const saveEvaluationDraft = vi.fn(async () => saved)
    let state = { evaluationCatalog: catalog, modalStack: [], error: '', errorSource: '' }
    const controller = createEvaluationLifecycleController({
      api: { ...emptyCatalogApis, saveEvaluationDraft, evaluationCase: async () => createCatalog().dossier(row.case_id) }, getState: () => state, setState: next => { state = next },
      draw: vi.fn(), activateModal: vi.fn(), document: { querySelector: vi.fn(() => null) }, window: browserWindow, randomUUID: () => 'instance-1',
    })
    controller.showDraft({ id: 'case-trigger' }, row.case_id)
    const editHtml = renderModal(state)
    expect(editHtml).toMatch(/id="eval-draft-case_id"[^>]*readonly/)
    expect(editHtml).toContain('knowledge/inventory/artifacts.json')
    expect(editHtml).not.toContain('id="eval-draft-dataset"')
    controller.updateDraft('query', 'edited complete query')

    await controller.saveDraft()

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
      const saveEvaluationDraft = vi.fn()
      let state = { evaluationCatalog: catalog, modalStack: [], error: '', errorSource: '' }
      const controller = createEvaluationLifecycleController({
        api: { ...emptyCatalogApis, saveEvaluationDraft }, getState: () => state, setState: next => { state = next },
        draw: vi.fn(), activateModal: vi.fn(), document: { querySelector: vi.fn(() => null) }, window: browserWindow, randomUUID: () => 'instance-1',
      })
      controller.showDraft({ id: 'add-evaluation-case' })
      if (suite === 'phase45') controller.updateDraft('suite', suite)
      const initial = state.modalStack.at(-1)
      expect(initial.canSave).toBe(false)
      expect(initial.draft).toMatchObject({ case_id: '', query: '', expected_result: '', required_positives: '', hard_negatives: '' })
      expect(initial.draft.advanced).not.toContain('P0-document-object')
      expect(initial.draft.advanced).not.toContain('XF-BCIN-8211-error-dismiss')
      expect(initial.draft.advanced).not.toContain('knowledge:document')
      expect(initial.draft.advanced).not.toContain('xf:error-dismiss')
      await controller.saveDraft()
      expect(saveEvaluationDraft).not.toHaveBeenCalled()
    }
  })

  it('saves complete neutral Phase 0 and Phase 4.5 definitions as inactive drafts', async () => {
    const catalog = await createCatalog().list()
    for (const suite of ['phase0', 'phase45']) {
      let saved
      const saveEvaluationDraft = vi.fn(async body => {
        saved = { schema_version: 2, draft_id: `draft-${suite}`, case_id: body.definition.case_id, target_suite: suite, definition: body.definition, definition_digest: `sha256:${'a'.repeat(64)}`, enabled: false, application_state: 'not-enabled', is_latest: true }
        return saved
      })
      let state = { evaluationCatalog: catalog, modalStack: [], error: '', errorSource: '' }
      const controller = createEvaluationLifecycleController({
        api: { ...emptyCatalogApis, saveEvaluationDraft, evaluationDrafts: async () => ({ drafts: saved ? [saved] : [] }) }, getState: () => state, setState: next => { state = next },
        draw: vi.fn(), activateModal: vi.fn(), document: { querySelector: vi.fn(() => null) }, window: browserWindow, randomUUID: () => 'instance-1',
      })
      controller.showDraft({ id: 'add-evaluation-case' })
      if (suite === 'phase45') controller.updateDraft('suite', suite)
      controller.updateDraft('case_id', suite === 'phase0' ? 'P0-new-browser' : 'XF-new-browser')
      controller.updateDraft('query', `${suite} complete browser query`)
      controller.updateDraft('expected_result', `${suite} expected retrieval behavior`)
      controller.updateDraft('required_positives', `${suite}:positive`)
      controller.updateDraft('hard_negatives', `${suite}:negative`)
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
      controller.updateDraft('advanced', JSON.stringify(complete, null, 2))
      expect(state.modalStack.at(-1).canSave).toBe(true)

      const modalHtml = renderModal(state)
      expect(modalHtml).toContain('Advanced evaluator JSON')
      expect(modalHtml).not.toContain('Golden plans')
      expect(modalHtml).not.toContain('id="eval-draft-dataset"')
      await controller.saveDraft()

      const request = saveEvaluationDraft.mock.calls[0][0]
      expect(request).toMatchObject({ kind: 'new', target_suite: suite, actor: 'local-operator' })
      expect(() => normalizeEvaluationCaseDefinition(suite, request.definition)).not.toThrow()
      expect(request.definition.case_id).toBe(suite === 'phase0' ? 'P0-new-browser' : 'XF-new-browser')
      expect(state.modalStack.at(-1)).toMatchObject({ id: 'evaluation-lifecycle', drafts: [expect.objectContaining({ enabled: false })] })
    }
  })

  it('decides the exact visible promotion when another proposed packet is first', async () => {
    const other = { promotion_id: 'promotion-other', draft_id: 'draft-other', promotion_digest: `sha256:${'a'.repeat(64)}`, status: 'proposed' }
    const visible = { promotion_id: 'promotion-visible', draft_id: 'draft-visible', promotion_digest: `sha256:${'b'.repeat(64)}`, status: 'proposed' }
    const decideEvaluationPromotion = vi.fn(async () => ({ promotion: { ...visible, status: 'approved' } }))
    let state = {
      modalStack: [{ id: 'evaluation-lifecycle', instanceId: 'instance-visible', promotions: [other, visible], reviewReason: '' }],
    }
    const controller = createEvaluationLifecycleController({
      api: { ...emptyCatalogApis, decideEvaluationPromotion }, getState: () => state,
      setState: next => { state = next }, draw: vi.fn(), activateModal: vi.fn(),
      document: { querySelector: vi.fn(() => null) }, window: browserWindow, randomUUID: () => 'request-1',
    })

    await controller.decide({ dataset: {
      decision: 'approved', promotionId: visible.promotion_id, draftId: visible.draft_id,
      expectedPromotionDigest: visible.promotion_digest,
    } })

    expect(decideEvaluationPromotion).toHaveBeenCalledWith(visible.promotion_id, {
      request_id: 'request-1', decision: 'approved', reviewer: 'local-operator', reason: '',
      expected_promotion_digest: visible.promotion_digest,
    })
  })
})
