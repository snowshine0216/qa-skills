import { describe, expect, it, vi } from 'vitest'
import { createDashboardJobsController } from '../static/dashboardJobsController.js'

const harness = initial => {
  let state = initial
  return {
    getState: () => state,
    setState: next => { state = next },
    draw: vi.fn(),
  }
}

const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const apiFixture = () => ({
  summary: async () => ({ roots: { knowledge_display_root: 'knowledge/' } }),
  releases: async () => ({ releases: [{ pages: [{ page_id: 'article-1' }] }] }),
  artifacts: async () => ({ artifacts: [{ artifact_id: 'article-1', category: 'domain', status: 'processed' }] }),
  evalRuns: async () => ({ runs: [], state: 'not-run', diagnostics: [] }),
  evaluationJobs: async () => ({ jobs: [] }),
  evaluationSuites: async () => ({ suites: [], cases: [] }),
  evaluationDrafts: async () => ({ drafts: [] }),
  evaluationReplays: async () => ({ jobs: [] }),
  evaluationPromotions: async () => { throw new Error('EVALUATION_PERSISTENCE_FAILED') },
  feedback: async () => ({ events: [] }),
  retrievalFeedback: async () => ({ entries: [], diagnostics: [] }),
  syncRuns: async () => ({ runs: [] }),
  reviewBundles: async () => ({ bundles: [] }),
  glossary: async () => ({ digest: 'sha256:glossary', entries: [] }),
  journey: async () => ({ events: [] }),
  syncScan: async () => ({ configured_count: 0 }),
})

describe('dashboard jobs loading', () => {
  it('loads the retrieval feedback ledger and its diagnostics without coupling it to inventory availability', async () => {
    const api = apiFixture()
    api.evaluationPromotions = async () => ({ promotions: [] })
    api.retrievalFeedback = async () => ({
      entries: [{ event_id: 'feedback:current', query: 'session timeout', note: 'Prefer retry guidance.', reviewer: 'operator' }],
      diagnostics: [{ source_id: 'broken-line', code: 'INVALID_RETRIEVAL_FEEDBACK', message: 'ignored malformed record' }],
    })
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context })

    await controller.load()

    expect(context.getState()).toMatchObject({
      retrievalFeedback: [{ event_id: 'feedback:current', query: 'session timeout' }],
      retrievalFeedbackDiagnostics: [{ source_id: 'broken-line', code: 'INVALID_RETRIEVAL_FEEDBACK' }],
      inventoryConfidence: 'complete',
    })
  })

  it('turns a never-resolving optional read into a diagnostic without hiding inventory', async () => {
    const api = apiFixture()
    api.summary = () => new Promise(() => {})
    api.evaluationPromotions = async () => ({ promotions: [] })
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context, optionalTimeoutMs: 5 })

    await controller.load()
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      artifacts: [{ artifact_id: 'article-1' }],
      diagnostics: [{ job: 'summary', message: 'Optional dashboard read "summary" timed out after 5ms' }],
      inventoryConfidence: 'complete',
      availability: { summary: 'degraded', releases: 'available', evaluationPromotions: 'available', glossary: 'available' },
    }))
  })

  it('returns required inventory before a slow optional diagnostic settles', async () => {
    const slowSummary = deferred()
    const api = apiFixture()
    api.summary = () => slowSummary.promise
    api.evaluationPromotions = async () => ({ promotions: [] })
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context, optionalTimeoutMs: 5_000 })

    const loading = controller.load()
    await vi.waitFor(() => expect(context.getState().artifacts).toMatchObject([{ artifact_id: 'article-1' }]))
    expect(Object.isFrozen(context.getState().availability)).toBe(true)
    await loading
    expect(context.getState().artifacts).toEqual([{ artifact_id: 'article-1', category: 'domain', status: 'processed' }])

    slowSummary.resolve({ roots: { knowledge_display_root: 'knowledge/' } })
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      summary: { roots: { knowledge_display_root: 'knowledge/' } },
      diagnostics: [],
      inventoryConfidence: 'complete',
    }))
    expect(Object.isFrozen(context.getState().availability)).toBe(true)
  })

  it('keeps inventory and a safe glossary fallback when glossary is malformed, then recovers on retry', async () => {
    const api = apiFixture()
    api.glossary = async () => ({ digest: 'malformed', entries: 'malformed' })
    api.evaluationPromotions = async () => ({ promotions: [] })
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context })

    await controller.load()
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      artifacts: [{ artifact_id: 'article-1' }],
      glossary: { entries: [] },
      diagnostics: [{ job: 'glossary', message: 'Invalid glossary response shape' }],
      inventoryConfidence: 'complete',
      availability: { summary: 'available', releases: 'available', evaluationPromotions: 'available', glossary: 'degraded' },
    }))

    api.glossary = async () => ({ digest: 'sha256:recovered', entries: [{ abbreviation: 'QA' }] })
    await controller.retryOptionalDiagnostics()

    expect(context.getState()).toMatchObject({
      glossary: { digest: 'sha256:recovered', entries: [{ abbreviation: 'QA' }] },
      diagnostics: [],
      inventoryConfidence: 'complete',
    })
  })

  it('clears an optional timeout handle when the timeout fires', async () => {
    const api = apiFixture()
    api.summary = () => new Promise(() => {})
    const timerCallbacks = []
    const timerHandles = []
    const clearOptionalTimer = vi.fn()
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({
      api, ...context, optionalTimeoutMs: 5,
      setOptionalTimer: (callback, timeoutMs) => {
        timerCallbacks.push({ callback, timeoutMs })
        const handle = Symbol('optional-timeout')
        timerHandles.push(handle)
        return handle
      },
      clearOptionalTimer,
    })

    const loading = controller.load()
    await vi.waitFor(() => expect(timerCallbacks.length).toBe(4))
    timerCallbacks[0].callback()
    await loading

    expect(timerCallbacks[0].timeoutMs).toBe(5)
    expect(clearOptionalTimer).toHaveBeenCalledWith(timerHandles[0])
  })

  it.each([
    ['summary', () => ({ roots: 'malformed' }), () => ({ roots: { knowledge_display_root: 'knowledge/' } })],
    ['releases', () => ({ releases: 'malformed' }), () => ({ releases: [{ pages: [{ page_id: 'article-1' }] }] })],
    ['evaluationPromotions', () => ({ promotions: 'malformed' }), () => ({ promotions: [{ promotion_id: 'promotion-1' }] })],
  ])('degrades malformed %s responses and recovers through retry', async (job, malformed, valid) => {
    const api = apiFixture()
    api[job] = malformed
    if (job !== 'evaluationPromotions') api.evaluationPromotions = async () => ({ promotions: [] })
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context })

    await controller.load()
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      artifacts: [{ artifact_id: 'article-1' }],
      diagnostics: [{ job, message: `Invalid ${job} response shape` }],
      inventoryConfidence: 'complete',
    }))

    api[job] = valid
    await controller.retryOptionalDiagnostics()

    expect(context.getState()).toMatchObject({ diagnostics: [], inventoryConfidence: 'complete' })
  })

  it.each([
    ['array', [{ promotion_id: 'promotion-1' }, null]],
    ['envelope', { promotions: [{ promotion_id: 'promotion-1' }, 'malformed'] }],
  ])('rejects %s promotion responses containing non-object entries', async (_shape, malformed) => {
    const api = apiFixture()
    api.evaluationPromotions = async () => malformed
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context })

    await controller.load()
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      artifacts: [{ artifact_id: 'article-1' }],
      diagnostics: [{ job: 'evaluationPromotions', message: 'Invalid evaluationPromotions response shape' }],
      inventoryConfidence: 'complete',
    }))
  })

  it('keeps required artifacts when evaluation promotions fail', async () => {
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api: apiFixture(), ...context })

    await controller.load()
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      artifacts: [{ artifact_id: 'article-1' }],
      diagnostics: [{ job: 'evaluationPromotions', message: 'EVALUATION_PERSISTENCE_FAILED' }],
      inventoryConfidence: 'complete',
      availability: { summary: 'available', releases: 'available', evaluationPromotions: 'degraded', glossary: 'available' },
    }))
  })

  it('preserves successful evaluation promotions during initial loading', async () => {
    const api = apiFixture()
    api.evaluationPromotions = async () => [{ promotion_id: 'promotion-1' }]
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context })

    await controller.load()
    await vi.waitFor(() => expect(context.getState().evaluationPromotions).toEqual([{ promotion_id: 'promotion-1' }]))
  })

  it('normalizes the real evaluation promotions response envelope into state', async () => {
    const api = apiFixture()
    api.evaluationPromotions = async () => ({ promotions: [{ promotion_id: 'promotion-1' }] })
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context })

    await controller.load()
    await vi.waitFor(() => expect(context.getState().evaluationPromotions).toEqual([{ promotion_id: 'promotion-1' }]))
  })

  it('keeps promotion record diagnostics scoped to Evaluations without degrading Inventory', async () => {
    const api = apiFixture()
    api.evaluationPromotions = async () => ({
      promotions: [{ promotion_id: 'promotion-1' }],
      diagnostics: [{ promotion_id: 'broken-promotion', code: 'INVALID_PERSISTED_PROMOTION', message: 'digest mismatch' }],
    })
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context })

    await controller.load()
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      evaluationPromotions: [{ promotion_id: 'promotion-1' }],
      evaluationPromotionDiagnostics: [{ promotion_id: 'broken-promotion', code: 'INVALID_PERSISTED_PROMOTION' }],
      inventoryConfidence: 'complete',
      availability: { evaluationPromotions: 'degraded' },
    }))
    expect(context.getState().message).not.toMatch(/inventory count is degraded|degraded\/incomplete/i)
  })

  it('retries failed optional diagnostics through the controller and preserves inventory', async () => {
    let promotionAttempts = 0
    const api = apiFixture()
    api.evaluationPromotions = async () => {
      promotionAttempts += 1
      if (promotionAttempts === 1) throw new Error('EVALUATION_PERSISTENCE_FAILED')
      return [{ promotion_id: 'promotion-1' }]
    }
    const context = harness({ error: '', errorSource: '' })
    const controller = createDashboardJobsController({ api, ...context })

    await controller.load()
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      artifacts: [{ artifact_id: 'article-1' }],
      evaluationPromotions: [],
      diagnostics: [{ job: 'evaluationPromotions', message: 'EVALUATION_PERSISTENCE_FAILED' }],
      inventoryConfidence: 'complete',
    }))
    await controller.retryOptionalDiagnostics()
    await vi.waitFor(() => expect(context.getState()).toMatchObject({
      artifacts: [{ artifact_id: 'article-1' }],
      evaluationPromotions: [{ promotion_id: 'promotion-1' }],
      diagnostics: [],
      inventoryConfidence: 'complete',
    }))
    expect(context.getState().message).toBe('')
    expect(promotionAttempts).toBe(2)
  })

  it('does not let an older retry failure overwrite a newer success', async () => {
    const older = deferred()
    const newer = deferred()
    let promotionAttempts = 0
    const api = apiFixture()
    api.evaluationPromotions = () => {
      promotionAttempts += 1
      return promotionAttempts === 1 ? older.promise : newer.promise
    }
    const context = harness({
      error: '', errorSource: '', artifacts: [{ artifact_id: 'article-1' }],
      evaluationPromotions: [], diagnostics: [{ job: 'evaluationPromotions', message: 'previous failure' }],
    })
    const controller = createDashboardJobsController({ api, ...context })

    const olderRetry = controller.retryOptionalDiagnostics()
    const newerRetry = controller.retryOptionalDiagnostics()
    newer.resolve([{ promotion_id: 'promotion-newer' }])
    await newerRetry
    older.reject(new Error('stale failure'))
    await olderRetry

    expect(context.getState()).toMatchObject({
      artifacts: [{ artifact_id: 'article-1' }],
      evaluationPromotions: [{ promotion_id: 'promotion-newer' }],
      diagnostics: [],
      inventoryConfidence: 'complete',
    })
  })
})
