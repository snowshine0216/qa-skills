import { describe, expect, it, vi } from 'vitest'
import { createEvaluationLifecycleController } from '../static/evaluationLifecycleController.js'

const digest = character => `sha256:${character.repeat(64)}`
const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const catalogGate = () => {
  const response = deferred()
  const started = deferred()
  return {
    response,
    started: started.promise,
    api: {
      evaluationDrafts: async () => ({ drafts: [] }),
      evaluationReplays: async () => ({ jobs: [] }),
      evaluationPromotions: vi.fn(() => { started.resolve(); return response.promise }),
    },
  }
}

const lifecycle = overrides => ({
  id: 'evaluation-lifecycle', instanceId: 'instance-1', drafts: [], replays: [], promotions: [], reviewReason: '',
  ...overrides,
})

const editor = () => ({
  id: 'evaluation-draft', instanceId: 'instance-1', editing: true, triggerId: 'case-trigger', scrollY: 0,
  draft: {
    case_id: 'P0-instance-guard', suite: 'phase0', query: 'instance guard query',
    expected_result: 'Retrieve the guarded result.', required_positives: 'knowledge:positive',
    hard_negatives: 'knowledge:negative', gates: JSON.stringify({ recall: 1, precision: 1, ndcg: 1 }),
    base_case_id: 'P0-instance-guard', base_case_digest: digest('a'),
    advanced: JSON.stringify({
      case_id: 'P0-instance-guard', query: 'instance guard query', evidence_fixture: 'guard fixture',
      required_behavior: 'Retrieve the guarded result.', required_negatives: 'Exclude the negative.',
      primary_assertion: 'Select the positive.', as_of: '2026-08-06T00:00:00.000Z',
      source_snapshot_id: 'source-v1', knowledge_snapshot_id: 'knowledge-v1', limit: 10,
      positives: ['knowledge:positive'], negatives: ['knowledge:negative'], gates: { recall: 1, precision: 1, ndcg: 1 },
      fixtures: [{ artifact_id: 'knowledge:positive', label: 'Positive', search_text: 'instance guard query' }],
      required_facets: {}, assert_selected_facets: {}, excluded_keys: [], expected_empty: false,
    }),
  },
})

const savedDraft = (overrides = {}) => ({
  schema_version: 2, draft_id: 'draft-latest', kind: 'edit', case_id: 'P0-instance-guard',
  base_case_id: 'P0-instance-guard', base_case_digest: digest('a'), target_suite: 'phase0',
  definition_digest: digest('b'), definition: JSON.parse(editor().draft.advanced), is_latest: true,
  ...overrides,
})

const harness = ({ modal, api, randomUUID = () => 'request-1', controllerOptions = {} }) => {
  let state = { view: 'evaluations', evaluationCatalog: { cases: [] }, modalStack: modal === undefined ? [] : [modal] }
  const document = { querySelector: vi.fn(() => null) }
  const setState = vi.fn(next => { state = next })
  const draw = vi.fn()
  const controller = createEvaluationLifecycleController({
    api, getState: () => state, setState, draw, activateModal: vi.fn(), document,
    window: { scrollY: 0, requestAnimationFrame: operation => operation() }, randomUUID,
    ...controllerOptions,
  })
  return {
    controller, document, draw, state: () => state,
    replace: replacement => { state = { ...state, modalStack: replacement ? [replacement] : [] }; return state },
    navigate: view => { state = { ...state, view }; return state },
  }
}

const expectUnchanged = (subject, baseline, focusCalls) => {
  expect(subject.state()).toBe(baseline)
  expect(subject.document.querySelector).toHaveBeenCalledTimes(focusCalls)
}

describe('evaluation lifecycle async modal ownership', () => {
  it.each([
    ['case', (controller) => controller.showCase({ id: 'case-trigger' }, 'case-a'), 'evaluationCase'],
    ['saved draft', (controller) => controller.showSavedDraft({ id: 'draft-trigger' }, 'draft-a'), 'evaluationDraft'],
  ])('binds a pending %s lifecycle to its originating view generation', async (_label, start, method) => {
    const slow = deferred()
    const api = {
      [method]: vi.fn(() => slow.promise),
      evaluationCase: method === 'evaluationCase' ? vi.fn(() => slow.promise) : vi.fn(),
      evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
      evaluationPromotions: async () => ({ promotions: [] }),
    }
    const subject = harness({ api })
    const pending = start(subject.controller)
    const baseline = subject.navigate('inventory')
    slow.resolve(method === 'evaluationDraft'
      ? savedDraft({ kind: 'new', base_case_id: undefined, base_case_digest: undefined })
      : { case_id: 'case-a' })
    await pending

    expectUnchanged(subject, baseline, 0)
    expect(subject.state()).not.toHaveProperty('error')
  })

  it.each(['success', 'failure'])('invalidates a pending case lifecycle on navigation before late %s', async outcome => {
    const slowCase = deferred()
    let observedSignal
    const subject = harness({
      api: {
        evaluationCase: (_caseId, { signal }) => { observedSignal = signal; return slowCase.promise },
        evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
        evaluationPromotions: async () => ({ promotions: [] }),
      },
    })
    const pending = subject.controller.showCase({ id: 'case-trigger' }, 'case-a')

    subject.controller.invalidateLifecycleOpen()
    const baseline = subject.replace(undefined)
    if (outcome === 'success') slowCase.resolve({ case_id: 'case-a' })
    else slowCase.reject(new Error('late lifecycle failure'))
    await pending

    expect(observedSignal).toMatchObject({ aborted: true })
    expectUnchanged(subject, baseline, 0)
    expect(subject.state()).not.toHaveProperty('error')
  })

  it('keeps a newer case lifecycle open when an older case lookup resolves last', async () => {
    const slowCase = deferred()
    let olderSignal
    const api = {
      evaluationCase: vi.fn((caseId, { signal } = {}) => {
        if (caseId === 'case-a') { olderSignal = signal; return slowCase.promise }
        return Promise.resolve({ case_id: caseId })
      }),
      evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
      evaluationPromotions: async () => ({ promotions: [] }),
    }
    const subject = harness({ api })

    const older = subject.controller.showCase({ id: 'trigger-a' }, 'case-a')
    const newer = subject.controller.showCase({ id: 'trigger-b' }, 'case-b')
    expect(olderSignal).toMatchObject({ aborted: true })
    await newer
    slowCase.resolve({ case_id: 'case-a' })
    await older

    expect(subject.state().modalStack).toHaveLength(1)
    expect(subject.state().modalStack.at(-1)).toMatchObject({ dossier: { case_id: 'case-b' } })
  })

  it('keeps a newer saved-draft lifecycle open when an older draft lookup resolves last', async () => {
    const slowDraft = deferred()
    let olderSignal
    const standalone = draftId => savedDraft({
      draft_id: draftId, kind: 'new', case_id: draftId,
      base_case_id: undefined, base_case_digest: undefined,
      definition: { ...savedDraft().definition, case_id: draftId },
    })
    const api = {
      evaluationDraft: vi.fn((draftId, { signal } = {}) => {
        if (draftId === 'draft-a') { olderSignal = signal; return slowDraft.promise }
        return Promise.resolve(standalone(draftId))
      }),
      evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
      evaluationPromotions: async () => ({ promotions: [] }),
    }
    const subject = harness({ api })

    const older = subject.controller.showSavedDraft({ id: 'trigger-a' }, 'draft-a')
    const newer = subject.controller.showSavedDraft({ id: 'trigger-b' }, 'draft-b')
    expect(olderSignal).toMatchObject({ aborted: true })
    await newer
    slowDraft.resolve(standalone('draft-a'))
    await older

    expect(subject.state().modalStack).toHaveLength(1)
    expect(subject.state().modalStack.at(-1)).toMatchObject({ savedDraftId: 'draft-b' })
  })

  it('does not open a slow case lifecycle over an unrelated replacement modal', async () => {
    const slowCase = deferred()
    const subject = harness({
      api: {
        evaluationCase: () => slowCase.promise,
        evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
        evaluationPromotions: async () => ({ promotions: [] }),
      },
    })

    const pending = subject.controller.showCase({ id: 'trigger-a' }, 'case-a')
    const baseline = subject.replace({ id: 'help', instanceId: 'help-1' })
    slowCase.resolve({ case_id: 'case-a' })
    await pending

    expect(subject.state()).toBe(baseline)
  })

  it('preserves live draft input state without replacing the active field', () => {
    const subject = harness({ modal: editor(), api: {} })

    const canSave = subject.controller.updateDraft('query', 'changed immediately before save')

    expect(subject.state().modalStack.at(-1).draft.query).toBe('changed immediately before save')
    expect(canSave).toBe(true)
    expect(subject.draw).not.toHaveBeenCalled()
  })

  it('revises a changes-requested latest draft and saves an exact successor', async () => {
    const predecessor = savedDraft()
    const successor = savedDraft({
      draft_id: 'draft-successor', supersedes_draft_id: predecessor.draft_id,
      definition_digest: digest('c'), definition: { ...predecessor.definition, query: 'revised query' },
    })
    const promotion = {
      promotion_id: 'promotion-1', draft_id: predecessor.draft_id,
      promotion_digest: digest('d'), status: 'changes-requested',
    }
    const saveEvaluationDraft = vi.fn(async () => successor)
    const subject = harness({
      modal: lifecycle({ drafts: [predecessor], promotions: [promotion] }),
      api: {
        saveEvaluationDraft,
        evaluationDrafts: async () => ({ drafts: [{ ...predecessor, is_latest: false }, successor] }),
        evaluationReplays: async () => ({ jobs: [] }),
        evaluationPromotions: async () => ({ promotions: [] }),
      },
    })

    subject.controller.reviseDraft({ dataset: { draftId: predecessor.draft_id } })
    expect(subject.state().modalStack.at(-1)).toMatchObject({
      id: 'evaluation-draft', revising: true, editing: true,
      draft: {
        case_id: predecessor.case_id, query: predecessor.definition.query,
        base_case_id: predecessor.base_case_id, base_case_digest: predecessor.base_case_digest,
        supersedes_draft_id: predecessor.draft_id,
      },
    })

    subject.controller.updateDraft('query', 'revised query')
    await subject.controller.saveDraft()

    expect(saveEvaluationDraft).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'edit', base_case_id: predecessor.base_case_id,
      expected_base_digest: predecessor.base_case_digest,
      supersedes_draft_id: predecessor.draft_id,
      definition: expect.objectContaining({ query: 'revised query' }),
    }))
    expect(subject.state().modalStack.at(-1)).toMatchObject({
      id: 'evaluation-lifecycle', savedDraftId: successor.draft_id,
      drafts: [
        expect.objectContaining({ draft_id: predecessor.draft_id, is_latest: false }),
        expect.objectContaining({ draft_id: successor.draft_id, is_latest: true }),
      ],
    })
  })

  it('keeps a stale predecessor editor open when another successor wins first', async () => {
    const predecessor = savedDraft()
    const promotion = {
      promotion_id: 'promotion-1', draft_id: predecessor.draft_id,
      promotion_digest: digest('d'), status: 'changes-requested',
    }
    const evaluationDrafts = vi.fn()
    const subject = harness({
      modal: lifecycle({ drafts: [predecessor], promotions: [promotion] }),
      api: {
        saveEvaluationDraft: vi.fn(async () => { throw new Error('Evaluation draft successor does not name the latest revision') }),
        evaluationDrafts,
      },
    })

    subject.controller.reviseDraft({ dataset: { draftId: predecessor.draft_id } })
    subject.controller.updateDraft('query', 'operator changes retained')
    await subject.controller.saveDraft()

    expect(evaluationDrafts).not.toHaveBeenCalled()
    expect(subject.state().modalStack.at(-1)).toMatchObject({
      id: 'evaluation-draft', revising: true, pendingAction: '',
      error: 'Evaluation draft successor does not name the latest revision',
      draft: { query: 'operator changes retained', supersedes_draft_id: predecessor.draft_id },
    })
  })

  it('preserves a new-case draft series when saving its successor', async () => {
    const predecessor = savedDraft({
      kind: 'new', base_case_id: undefined, base_case_digest: undefined,
      case_id: 'XF-new-series', target_suite: 'phase45',
      definition: { ...JSON.parse(editor().draft.advanced), case_id: 'XF-new-series' },
    })
    const promotion = { promotion_id: 'promotion-new', draft_id: predecessor.draft_id, status: 'rejected' }
    const successor = { ...predecessor, draft_id: 'draft-new-successor', supersedes_draft_id: predecessor.draft_id }
    const saveEvaluationDraft = vi.fn(async () => successor)
    const subject = harness({
      modal: lifecycle({ drafts: [predecessor], promotions: [promotion] }),
      api: {
        saveEvaluationDraft,
        evaluationDrafts: async () => ({ drafts: [{ ...predecessor, is_latest: false }, successor] }),
        evaluationReplays: async () => ({ jobs: [] }), evaluationPromotions: async () => ({ promotions: [] }),
      },
    })

    subject.controller.reviseDraft({ dataset: { draftId: predecessor.draft_id } })
    await subject.controller.saveDraft()

    expect(saveEvaluationDraft).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'new', target_suite: 'phase45', supersedes_draft_id: predecessor.draft_id,
    }))
    expect(saveEvaluationDraft.mock.calls[0][0]).not.toHaveProperty('base_case_id')
  })

  it('does not reopen or focus an editor that closes while its save is pending', async () => {
    const save = deferred()
    const saved = {
      draft_id: 'draft-1', case_id: 'P0-instance-guard', target_suite: 'phase0', definition_digest: digest('b'),
      definition: JSON.parse(editor().draft.advanced),
    }
    const subject = harness({
      modal: editor(),
      api: {
        saveEvaluationDraft: vi.fn(() => save.promise), evaluationDrafts: async () => ({ drafts: [] }),
        evaluationReplays: async () => ({ jobs: [] }), evaluationPromotions: async () => ({ promotions: [] }),
      },
    })

    const pending = subject.controller.saveDraft()
    const baseline = subject.replace(null)
    const focusCalls = subject.document.querySelector.mock.calls.length
    save.resolve(saved)
    await pending

    expectUnchanged(subject, baseline, focusCalls)
  })

  it('does not overwrite a replacement modal after replay catalog refresh', async () => {
    const gate = catalogGate()
    const subject = harness({
      modal: lifecycle(),
      api: {
        ...gate.api, replayEvaluation: async () => ({ job: { run_id: 'run-1' } }),
        evaluationReplay: async () => ({ run_id: 'run-1', status: 'completed', passed: true }),
      },
    })

    const pending = subject.controller.replay({ dataset: { origin: 'governed', caseId: 'P0-instance-guard' } })
    await gate.started
    const baseline = subject.replace({ id: 'help', instanceId: 'replacement-1' })
    const focusCalls = subject.document.querySelector.mock.calls.length
    gate.response.resolve({ promotions: [] })
    await pending

    expectUnchanged(subject, baseline, focusCalls)
  })

  it('reuses replay request identity after failure and renews it after intent change or success', async () => {
    const randomUUID = vi.fn()
      .mockReturnValueOnce('request-1')
      .mockReturnValueOnce('request-2')
      .mockReturnValueOnce('request-3')
    let attempt = 0
    const replayEvaluation = vi.fn(async () => {
      attempt += 1
      if (attempt <= 3 || attempt === 5) throw new Error('transport unavailable')
      return { job: { run_id: 'run-1' } }
    })
    const api = {
      replayEvaluation,
      evaluationReplay: async () => ({ run_id: 'run-1', status: 'completed', passed: true }),
      evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
      evaluationPromotions: async () => ({ promotions: [] }),
    }
    const subject = harness({ modal: lifecycle(), api, randomUUID })
    const governed = { dataset: { origin: 'governed', caseId: 'P0-instance-guard' } }
    const draft = { dataset: { origin: 'draft', draftId: 'draft-1' } }

    await subject.controller.replay(governed)
    await subject.controller.replay(governed)
    await subject.controller.replay(draft)
    await subject.controller.replay(draft)
    await subject.controller.replay(draft)

    expect(replayEvaluation.mock.calls.map(([body]) => body.request_id))
      .toEqual(['request-1', 'request-1', 'request-2', 'request-2', 'request-3'])
    expect(randomUUID).toHaveBeenCalledTimes(3)
  })

  it('renews replay request identity after the lifecycle modal closes and reopens', async () => {
    const randomUUID = vi.fn()
      .mockReturnValueOnce('request-first-modal')
      .mockReturnValueOnce('request-reopened-modal')
    const replayEvaluation = vi.fn(async () => { throw new Error('transport unavailable') })
    const subject = harness({ modal: lifecycle(), api: { replayEvaluation }, randomUUID })
    const button = { dataset: { origin: 'governed', caseId: 'P0-instance-guard' } }

    await subject.controller.replay(button)
    subject.replace(null)
    subject.replace(lifecycle({ instanceId: 'instance-2' }))
    await subject.controller.replay(button)

    expect(replayEvaluation.mock.calls.map(([body]) => body.request_id))
      .toEqual(['request-first-modal', 'request-reopened-modal'])
  })

  it('renews replay request identity after a refreshed catalog observes its durable result', async () => {
    const randomUUID = vi.fn()
      .mockReturnValueOnce('request-uncertain')
      .mockReturnValueOnce('promotion-request')
      .mockReturnValueOnce('request-after-refresh')
    const replayEvaluation = vi.fn(async () => { throw new Error('transport unavailable') })
    const subject = harness({
      modal: lifecycle(), randomUUID,
      api: {
        replayEvaluation,
        promoteEvaluationDraft: async () => ({}),
        evaluationDrafts: async () => ({ drafts: [] }),
        evaluationReplays: async () => ({
          jobs: [{ run_id: 'run-observed', request_id: 'request-uncertain', status: 'completed' }],
        }),
        evaluationPromotions: async () => ({ promotions: [] }),
      },
    })
    const button = { dataset: { origin: 'governed', caseId: 'P0-instance-guard' } }

    await subject.controller.replay(button)
    await subject.controller.promote({ dataset: { draftId: 'draft-1' } })
    await subject.controller.replay(button)

    expect(replayEvaluation.mock.calls.map(([body]) => body.request_id))
      .toEqual(['request-uncertain', 'request-after-refresh'])
  })

  it('backs off replay polling and reports an actionable deadline', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(0))
    const pollTimes = []
    const evaluationReplay = vi.fn(async () => {
      pollTimes.push(Date.now())
      return { run_id: 'run-stuck', status: 'running' }
    })
    const subject = harness({
      modal: lifecycle(),
      api: {
        replayEvaluation: async () => ({ job: { run_id: 'run-stuck' } }), evaluationReplay,
      },
      controllerOptions: { now: () => Date.now() },
    })

    try {
      const pending = subject.controller.replay({
        dataset: { origin: 'governed', caseId: 'P0-instance-guard' },
      })
      await vi.runAllTimersAsync()
      await pending

      expect(evaluationReplay.mock.calls.length).toBeGreaterThan(5)
      expect(evaluationReplay.mock.calls.length).toBeLessThan(40)
      expect(pollTimes.slice(0, 5)).toEqual([0, 100, 300, 700, 1_500])
      expect(subject.state().modalStack.at(-1)).toMatchObject({
        pendingAction: '',
        error: expect.stringMatching(/30 seconds.*still be running.*refresh/i),
      })
    } finally {
      subject.replace(null)
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })

  it('bounds a replay status request that never settles', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(0))
    let capturedSignal
    const subject = harness({
      modal: lifecycle(),
      api: {
        replayEvaluation: async () => ({ job: { run_id: 'run-unreachable' } }),
        evaluationReplay: vi.fn((_runId, { signal } = {}) => {
          capturedSignal = signal
          return new Promise((resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason)))
        }),
      },
      controllerOptions: { now: () => Date.now() },
    })

    try {
      const pending = subject.controller.replay({
        dataset: { origin: 'governed', caseId: 'P0-instance-guard' },
      })
      await vi.advanceTimersByTimeAsync(30_000)
      await pending

      expect(subject.state().modalStack.at(-1).error)
        .toMatch(/30 seconds.*still be running.*refresh/i)
      expect(capturedSignal).toMatchObject({ aborted: true })
      expect(capturedSignal.reason).toBeInstanceOf(Error)
      expect(capturedSignal.reason.message).toMatch(/30 seconds.*refresh/i)
    } finally {
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })

  it('does not reopen a closed modal after promotion catalog refresh', async () => {
    const gate = catalogGate()
    const subject = harness({
      modal: lifecycle(),
      api: { ...gate.api, promoteEvaluationDraft: async () => ({ promotion: { promotion_id: 'promotion-1' } }) },
    })

    const pending = subject.controller.promote({ dataset: { draftId: 'draft-1' } })
    await gate.started
    const baseline = subject.replace(null)
    const focusCalls = subject.document.querySelector.mock.calls.length
    gate.response.resolve({ promotions: [] })
    await pending

    expectUnchanged(subject, baseline, focusCalls)
  })

  it('reuses promotion request identity after failure and renews it after intent change or success', async () => {
    const randomUUID = vi.fn()
      .mockReturnValueOnce('promotion-request-1')
      .mockReturnValueOnce('promotion-request-2')
      .mockReturnValueOnce('promotion-request-3')
    let attempt = 0
    const promoteEvaluationDraft = vi.fn(async () => {
      attempt += 1
      if (attempt <= 3 || attempt === 5) throw new Error('promotion transport unavailable')
      return { promotion: { promotion_id: 'promotion-1' } }
    })
    const subject = harness({
      modal: lifecycle(), randomUUID,
      api: {
        promoteEvaluationDraft,
        evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
        evaluationPromotions: async () => ({ promotions: [] }),
      },
    })
    const first = { dataset: { draftId: 'draft-1' } }
    const second = { dataset: { draftId: 'draft-2' } }

    await subject.controller.promote(first)
    await subject.controller.promote(first)
    await subject.controller.promote(second)
    await subject.controller.promote(second)
    await subject.controller.promote(second)

    expect(promoteEvaluationDraft.mock.calls.map(([draftId, body]) => [draftId, body.request_id]))
      .toEqual([
        ['draft-1', 'promotion-request-1'], ['draft-1', 'promotion-request-1'],
        ['draft-2', 'promotion-request-2'], ['draft-2', 'promotion-request-2'],
        ['draft-2', 'promotion-request-3'],
      ])
    expect(randomUUID).toHaveBeenCalledTimes(3)
  })

  it('does not overwrite a replacement modal after decision catalog refresh', async () => {
    const gate = catalogGate()
    const promotion = { promotion_id: 'promotion-1', draft_id: 'draft-1', promotion_digest: digest('c'), status: 'proposed' }
    const subject = harness({
      modal: lifecycle({ promotions: [promotion] }),
      api: { ...gate.api, decideEvaluationPromotion: async () => ({ promotion: { ...promotion, status: 'approved' } }) },
    })

    const pending = subject.controller.decide({ dataset: {
      decision: 'approved', promotionId: promotion.promotion_id, draftId: promotion.draft_id,
      expectedPromotionDigest: promotion.promotion_digest,
    } })
    await gate.started
    const baseline = subject.replace({ id: 'artifact', instanceId: 'replacement-2' })
    const focusCalls = subject.document.querySelector.mock.calls.length
    gate.response.resolve({ promotions: [] })
    await pending

    expectUnchanged(subject, baseline, focusCalls)
  })

  it('copies only the apply command bound to the visible promotion and reports status accessibly', async () => {
    const copyText = vi.fn(async () => {})
    const promotion = {
      promotion_id: 'promotion-visible', draft_id: 'draft-1', status: 'approved',
      apply_command: "node apply --promotion 'promotion-visible'",
    }
    const subject = harness({
      modal: lifecycle({ promotions: [promotion] }), api: {}, controllerOptions: { copyText },
    })

    await subject.controller.copyApplyCommand({ dataset: { promotionId: promotion.promotion_id } })

    expect(copyText).toHaveBeenCalledWith(promotion.apply_command)
    expect(subject.state().modalStack.at(-1)).toMatchObject({ applyCopyStatus: 'Apply command copied.' })
  })

  it('does not copy a stale command or attach a completed copy response to another modal', async () => {
    const copy = deferred()
    const copyText = vi.fn(() => copy.promise)
    const promotion = {
      promotion_id: 'promotion-visible', draft_id: 'draft-1', status: 'approved',
      apply_command: "node apply --promotion 'promotion-visible'",
    }
    const subject = harness({
      modal: lifecycle({ promotions: [promotion] }), api: {}, controllerOptions: { copyText },
    })

    await subject.controller.copyApplyCommand({ dataset: { promotionId: 'promotion-stale' } })
    expect(copyText).not.toHaveBeenCalled()
    expect(subject.state().modalStack.at(-1).applyCopyStatus).toContain('stale')

    const pending = subject.controller.copyApplyCommand({ dataset: { promotionId: promotion.promotion_id } })
    const baseline = subject.replace({ id: 'artifact', instanceId: 'replacement-copy' })
    copy.resolve()
    await pending
    expect(subject.state()).toBe(baseline)
  })

  it('reuses decision request identity only for an unchanged failed semantic intent', async () => {
    const randomUUID = vi.fn()
      .mockReturnValueOnce('decision-request-1')
      .mockReturnValueOnce('decision-request-2')
      .mockReturnValueOnce('decision-request-3')
      .mockReturnValueOnce('decision-request-4')
    const promotion = {
      promotion_id: 'promotion-1', draft_id: 'draft-1', promotion_digest: digest('c'), status: 'proposed',
    }
    let attempt = 0
    const decideEvaluationPromotion = vi.fn(async () => {
      attempt += 1
      if (attempt !== 5) throw new Error('decision transport unavailable')
      return { promotion: { ...promotion, status: 'approved' } }
    })
    const subject = harness({
      modal: lifecycle({ promotions: [promotion], reviewReason: 'reason-a' }), randomUUID,
      api: {
        decideEvaluationPromotion,
        evaluationDrafts: async () => ({ drafts: [] }), evaluationReplays: async () => ({ jobs: [] }),
        evaluationPromotions: async () => ({ promotions: [promotion] }),
      },
    })
    const button = decision => ({ dataset: {
      decision, promotionId: promotion.promotion_id, draftId: promotion.draft_id,
      expectedPromotionDigest: promotion.promotion_digest,
    } })

    await subject.controller.decide(button('approved'))
    await subject.controller.decide(button('approved'))
    subject.controller.updateReviewReason('reason-b')
    await subject.controller.decide(button('approved'))
    await subject.controller.decide(button('rejected'))
    await subject.controller.decide(button('rejected'))
    await subject.controller.decide(button('rejected'))

    expect(decideEvaluationPromotion.mock.calls.map(([promotionId, body]) => ({
      promotionId, requestId: body.request_id, decision: body.decision, reason: body.reason,
    }))).toEqual([
      { promotionId: 'promotion-1', requestId: 'decision-request-1', decision: 'approved', reason: 'reason-a' },
      { promotionId: 'promotion-1', requestId: 'decision-request-1', decision: 'approved', reason: 'reason-a' },
      { promotionId: 'promotion-1', requestId: 'decision-request-2', decision: 'approved', reason: 'reason-b' },
      { promotionId: 'promotion-1', requestId: 'decision-request-3', decision: 'rejected', reason: 'reason-b' },
      { promotionId: 'promotion-1', requestId: 'decision-request-3', decision: 'rejected', reason: 'reason-b' },
      { promotionId: 'promotion-1', requestId: 'decision-request-4', decision: 'rejected', reason: 'reason-b' },
    ])
    expect(randomUUID).toHaveBeenCalledTimes(4)
  })

  it('shows a stale binding error without writing a promotion decision', async () => {
    const decideEvaluationPromotion = vi.fn()
    const promotion = { promotion_id: 'promotion-1', draft_id: 'draft-1', promotion_digest: digest('d'), status: 'proposed' }
    const subject = harness({
      modal: lifecycle({ promotions: [promotion] }),
      api: { decideEvaluationPromotion },
    })

    await subject.controller.decide({ dataset: {
      decision: 'approved', promotionId: promotion.promotion_id, draftId: promotion.draft_id,
      expectedPromotionDigest: digest('e'),
    } })

    expect(decideEvaluationPromotion).not.toHaveBeenCalled()
    expect(subject.state().modalStack.at(-1).error).toContain('stale or unavailable')
  })

  it('rejects a promotion action bound to a different draft without an API write', async () => {
    const decideEvaluationPromotion = vi.fn()
    const promotion = {
      promotion_id: 'promotion-1', draft_id: 'draft-visible', promotion_digest: digest('f'), status: 'proposed',
    }
    const subject = harness({ modal: lifecycle({ promotions: [promotion] }), api: { decideEvaluationPromotion } })

    await subject.controller.decide({ dataset: {
      decision: 'approved', promotionId: promotion.promotion_id, draftId: 'draft-other',
      expectedPromotionDigest: promotion.promotion_digest,
    } })

    expect(decideEvaluationPromotion).not.toHaveBeenCalled()
    expect(subject.state().modalStack.at(-1).error).toContain('stale or unavailable')
  })
})
