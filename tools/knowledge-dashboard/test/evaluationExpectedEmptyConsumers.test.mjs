import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { normalizeEvaluationCaseDefinition } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { createEvaluationCatalog } from '../lib/evaluationCatalog.mjs'
import { createSupportModalController } from '../static/supportModalController.js'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const createCatalog = () => createEvaluationCatalog({
  caseRoot: resolve(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases'),
  knowledgeRoot: resolve(repoRoot, 'knowledge'),
  evaluationRoot: resolve(repoRoot, 'output', 'absent-expected-empty-consumer'),
  stateRoot: resolve(repoRoot, 'output', 'absent-expected-empty-consumer-state'),
})

const createHarness = async () => {
  const evaluationCatalog = await createCatalog().list()
  const saveEvaluationDraft = vi.fn(async body => ({
    draft_id: `draft-${body.definition.case_id}`, case_id: body.definition.case_id, enabled: false,
  }))
  let state = { evaluationCatalog, modalStack: [], error: '', errorSource: '' }
  const controller = createSupportModalController({
    api: { saveEvaluationDraft }, getState: () => state, setState: next => { state = next },
    draw: vi.fn(), activateModal: vi.fn(), document: { querySelector: vi.fn(() => null) }, window: { scrollY: 0 },
  })
  return { controller, saveEvaluationDraft, getState: () => state }
}

const completeNewDraft = (controller, getState, expectedEmpty) => {
  controller.showEvaluationDraft({ id: 'add-evaluation-case' })
  controller.updateEvaluationDraft('suite', 'phase45')
  controller.updateEvaluationDraft('case_id', 'XF-new-expected-empty')
  controller.updateEvaluationDraft('query', 'valid query with no eligible patterns')
  controller.updateEvaluationDraft('expected_result', 'Return an explicit empty result.')
  controller.updateEvaluationDraft('required_positives', '')
  controller.updateEvaluationDraft('hard_negatives', 'xf:empty-candidate')
  const advanced = {
    ...JSON.parse(getState().modalStack.at(-1).draft.advanced),
    evidence_fixture: 'Expected-empty fixture', required_negatives: 'Weak unrelated candidate.',
    primary_assertion: 'Selected count = 0', as_of: '2026-08-06T00:00:00.000Z',
    source_snapshot_id: 'source-empty-v1', knowledge_snapshot_id: 'knowledge-empty-v1', limit: 10,
    fixtures: [{ artifact_id: 'xf:empty-candidate', label: 'negative', search_text: 'empty candidate' }],
    ...(expectedEmpty === undefined ? {} : { expected_empty: expectedEmpty }),
  }
  if (expectedEmpty === undefined) delete advanced.expected_empty
  controller.updateEvaluationDraft('advanced', JSON.stringify(advanced, null, 2))
}

describe('expected-empty evaluation draft consumers', () => {
  it('saves a governed expected-empty edit with an intentionally blank positives field', async () => {
    const { controller, saveEvaluationDraft, getState } = await createHarness()
    const row = getState().evaluationCatalog.cases.find(item => item.case_id === 'P0-sparse-net-new')
    controller.showEvaluationDraft({ id: 'expected-empty-trigger' }, row.case_id)

    expect(getState().modalStack.at(-1).draft.required_positives).toBe('')
    expect(getState().modalStack.at(-1).canSave).toBe(true)
    controller.updateEvaluationDraft('query', 'edited expected-empty query')
    await controller.saveEvaluationDraft()

    const request = saveEvaluationDraft.mock.calls[0][0]
    expect(request).toMatchObject({
      kind: 'edit', base_case_id: row.case_id, expected_base_digest: row.definition_digest,
      definition: { case_id: row.case_id, query: 'edited expected-empty query', expected_empty: true, positives: [] },
    })
    expect(() => normalizeEvaluationCaseDefinition('phase0', request.definition)).not.toThrow()
  })

  it('saves a complete new expected-empty case with no inherited positive evidence', async () => {
    const { controller, saveEvaluationDraft, getState } = await createHarness()
    completeNewDraft(controller, getState, true)

    expect(getState().modalStack.at(-1).canSave).toBe(true)
    await controller.saveEvaluationDraft()

    const request = saveEvaluationDraft.mock.calls[0][0]
    expect(request).toMatchObject({
      kind: 'new', target_suite: 'phase45',
      definition: { case_id: 'XF-new-expected-empty', expected_empty: true, positives: [] },
    })
    expect(() => normalizeEvaluationCaseDefinition('phase45', request.definition)).not.toThrow()
    expect(getState().modalStack.at(-1).saved).toMatchObject({ enabled: false })
  })

  it.each([
    ['false', false],
    ['absent', undefined],
  ])('blocks blank positives when expected_empty is %s', async (_label, expectedEmpty) => {
    const { controller, saveEvaluationDraft, getState } = await createHarness()
    completeNewDraft(controller, getState, expectedEmpty)

    expect(getState().modalStack.at(-1).canSave).toBe(false)
    await controller.saveEvaluationDraft()

    expect(saveEvaluationDraft).not.toHaveBeenCalled()
    expect(getState().modalStack.at(-1)).toMatchObject({
      error: 'required positives is required.', errorField: 'required_positives',
    })
  })

  it('keeps malformed Advanced JSON disabled and rejects submission', async () => {
    const { controller, saveEvaluationDraft, getState } = await createHarness()
    completeNewDraft(controller, getState, true)
    controller.updateEvaluationDraft('advanced', '{"expected_empty":true')

    expect(getState().modalStack.at(-1).canSave).toBe(false)
    await controller.saveEvaluationDraft()

    expect(saveEvaluationDraft).not.toHaveBeenCalled()
    expect(getState().modalStack.at(-1)).toMatchObject({
      error: 'Advanced evaluator JSON must be a valid object.', errorField: 'advanced',
    })
  })
})
