import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { createEvaluationReplayAdapter } from '../lib/evaluationReplayAdapter.mjs'
import { createReplayExecutor } from '../lib/evaluationReplayLifecycle.mjs'
import { createEvaluationReplayStore } from '../lib/evaluationReplayStore.mjs'
import { createSyncOperationLock } from '../lib/syncOperationLock.mjs'

const temporaryRoots = []
const freshRoots = () => {
  const outputRoot = mkdtempSync(join(tmpdir(), 'evaluation-replay-'))
  temporaryRoots.push(outputRoot)
  return {
    outputRoot,
    stateRoot: join(outputRoot, 'knowledge-dashboard'),
    evaluationRoot: join(outputRoot, 'knowledge-corpus'),
    corpusRoot: join(outputRoot, 'corpus'),
  }
}
afterEach(() => temporaryRoots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const phase0Definition = Object.freeze({
  case_id: 'P0-replay',
  query: 'replay the governed case',
  evidence_fixture: 'fixture-p0',
  required_behavior: 'Return the governed result.',
  required_negatives: 'Exclude the hard negative.',
  primary_assertion: 'rank',
  as_of: '2026-08-05',
  source_snapshot_id: 'sha256:source-p0',
  knowledge_snapshot_id: 'sha256:knowledge-p0',
  limit: 5,
  positives: ['knowledge:positive'],
  negatives: ['knowledge:negative'],
  gates: { recall: 1, precision: 1, ndcg: 1 },
  fixtures: [
    { artifact_id: 'knowledge:positive', label: 'Positive', search_text: 'governed result', status: 'processed', facets: {} },
    { artifact_id: 'knowledge:negative', label: 'Negative', search_text: 'unrelated', status: 'processed', facets: {} },
  ],
})
const phase45Definition = Object.freeze({
  ...phase0Definition,
  case_id: 'XF-replay-draft',
  query: 'replay the immutable draft',
  evidence_fixture: 'fixture-xf',
  source_snapshot_id: 'sha256:source-xf',
  knowledge_snapshot_id: 'sha256:knowledge-xf',
  min_overlap: 1,
})
const governedRecord = Object.freeze({
  case_id: phase0Definition.case_id,
  suite: 'phase0',
  definition: phase0Definition,
  definition_digest: definitionDigest(phase0Definition),
})
const draftRecord = Object.freeze({
  schema_version: 2,
  draft_id: 'draft-xf-1',
  case_id: phase45Definition.case_id,
  target_suite: 'phase45',
  definition: phase45Definition,
  definition_digest: definitionDigest(phase45Definition),
  base_case_id: phase45Definition.case_id,
  base_case_digest: `sha256:${'b'.repeat(64)}`,
  replay_eligibility: { eligible: true, refusal: null },
})

const successfulResult = (suite, definition) => ({
  schema_version: 1,
  suite,
  offline: true,
  definition_digest: definitionDigest(definition),
  suites: [{ suite, summary: { failed: 0 }, cases: [{ case_id: definition.case_id, passed: true }] }],
  mutations: [],
  network_attempts: [],
  passed: true,
})

const createTrustedAdapter = ({ roots, runCase, writeArtifacts, catalog, drafts, hooks } = {}) => createEvaluationReplayAdapter({
  roots,
  catalog: catalog ?? {
    dossier: vi.fn(async caseId => {
      if (caseId !== governedRecord.case_id) throw new Error(`unknown governed ${caseId}`)
      return governedRecord
    }),
  },
  drafts: drafts ?? {
    get: vi.fn(async draftId => {
      if (draftId !== draftRecord.draft_id) throw new Error(`unknown draft ${draftId}`)
      return draftRecord
    }),
  },
  runnerVersion: 'runner-v1',
  runCase: runCase ?? (async (_corpusRoot, suite, definition) => successfulResult(suite, definition)),
  writeArtifacts,
  hooks,
})

const sequenceIdentity = (...ids) => {
  const remaining = [...ids]
  return () => remaining.shift()
}

const waitForTerminal = async (store, runId) => {
  await vi.waitUntil(async () => ['completed', 'failed', 'interrupted'].includes((await store.get(runId)).status))
  await store.waitForIdle()
  return store.get(runId)
}

describe('evaluation replay trusted adapter', () => {
  it('resolves exact governed and draft origins only from authoritative repositories', async () => {
    const roots = freshRoots()
    const catalog = { dossier: vi.fn(async () => governedRecord) }
    const drafts = { get: vi.fn(async () => draftRecord) }
    const adapter = createTrustedAdapter({ roots, catalog, drafts })

    const governed = await adapter.prepare({
      runId: 'eval-phase0-governed', requestId: randomUUID(),
      request: { definition_origin: 'governed', case_id: governedRecord.case_id },
    })
    const draft = await adapter.prepare({
      runId: 'eval-phase45-draft', requestId: randomUUID(),
      request: { definition_origin: 'draft', draft_id: draftRecord.draft_id },
    })

    expect(catalog.dossier).toHaveBeenCalledWith(governedRecord.case_id)
    expect(drafts.get).toHaveBeenCalledWith(draftRecord.draft_id)
    expect(governed.manifest).toMatchObject({
      suite: 'phase0', definition_origin: 'governed', case_id: governedRecord.case_id,
      definition_digest: governedRecord.definition_digest,
    })
    expect(draft.manifest).toMatchObject({
      suite: 'phase45', definition_origin: 'draft', draft_id: draftRecord.draft_id,
      definition_digest: draftRecord.definition_digest, base_case_id: draftRecord.base_case_id,
      base_case_digest: draftRecord.base_case_digest,
    })
    expect(governed.manifest).not.toHaveProperty('definition')
    expect(draft.manifest).not.toHaveProperty('definition')
  })

  it('atomically persists immutable definition and manifest before invoking the runner', async () => {
    const roots = freshRoots()
    let observed
    const runCase = vi.fn(async (_corpusRoot, suite, definition) => {
      const inputRoot = join(roots.evaluationRoot, 'eval-phase0-atomic', 'input')
      observed = {
        definition: JSON.parse(readFileSync(join(inputRoot, 'definition.json'), 'utf8')),
        manifest: JSON.parse(readFileSync(join(inputRoot, 'manifest.json'), 'utf8')),
      }
      return successfulResult(suite, definition)
    })
    const adapter = createTrustedAdapter({ roots, runCase })
    const requestId = randomUUID()
    await adapter.prepare({
      runId: 'eval-phase0-atomic', requestId,
      request: { definition_origin: 'governed', case_id: governedRecord.case_id },
    })
    const result = await adapter.execute({ runId: 'eval-phase0-atomic', update: async () => {} })

    expect(observed.definition).toEqual(phase0Definition)
    expect(observed.manifest).toMatchObject({ request_id: requestId, runner_version: 'runner-v1' })
    expect(result).toMatchObject({
      suite: 'phase0', definition_origin: 'governed', definition_digest: governedRecord.definition_digest,
      request_id: requestId, case_count: 1,
    })
    expect(existsSync(join(roots.evaluationRoot, 'eval-phase0-atomic', 'result.json'))).toBe(true)
  })

  it.each([
    ['suite', manifest => ({ ...manifest, suite: 'phase45' }), 'suite'],
    ['definition digest', manifest => ({ ...manifest, definition_digest: `sha256:${'0'.repeat(64)}` }), 'digest'],
  ])('rejects a persisted manifest %s mismatch before execution', async (_label, tamper, message) => {
    const roots = freshRoots()
    const runCase = vi.fn()
    const adapter = createTrustedAdapter({ roots, runCase })
    await adapter.prepare({
      runId: 'eval-phase0-tampered', requestId: randomUUID(),
      request: { definition_origin: 'governed', case_id: governedRecord.case_id },
    })
    const manifestPath = join(roots.evaluationRoot, 'eval-phase0-tampered', 'input', 'manifest.json')
    writeFileSync(manifestPath, `${JSON.stringify(tamper(JSON.parse(readFileSync(manifestPath, 'utf8'))), null, 2)}\n`)

    await expect(adapter.execute({ runId: 'eval-phase0-tampered', update: async () => {} })).rejects.toThrow(new RegExp(message, 'i'))
    expect(runCase).not.toHaveBeenCalled()
  })

  it('copies the exact persisted input for retry and changes only request identity and retry provenance', async () => {
    const roots = freshRoots()
    const adapter = createTrustedAdapter({ roots })
    const originalRequest = randomUUID()
    const retryRequest = randomUUID()
    await adapter.prepare({
      runId: 'eval-phase45-original', requestId: originalRequest,
      request: { definition_origin: 'draft', draft_id: draftRecord.draft_id },
    })
    await adapter.prepareRetry({
      runId: 'eval-phase45-retry', requestId: retryRequest, retryOf: 'eval-phase45-original',
    })

    const originalRoot = join(roots.evaluationRoot, 'eval-phase45-original', 'input')
    const retryRoot = join(roots.evaluationRoot, 'eval-phase45-retry', 'input')
    expect(readFileSync(join(retryRoot, 'definition.json'), 'utf8')).toBe(readFileSync(join(originalRoot, 'definition.json'), 'utf8'))
    const original = JSON.parse(readFileSync(join(originalRoot, 'manifest.json'), 'utf8'))
    const retry = JSON.parse(readFileSync(join(retryRoot, 'manifest.json'), 'utf8'))
    expect(retry).toEqual({ ...original, request_id: retryRequest, retry_of: 'eval-phase45-original' })
  })
})

describe('evaluation replay repository', () => {
  it.each([
    [{ definition_origin: 'governed', case_id: governedRecord.case_id }, 'request_id'],
    [{ request_id: 'not-a-uuid', definition_origin: 'governed', case_id: governedRecord.case_id }, 'UUID'],
    [{ request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id, suite: 'phase0' }, 'suite'],
    [{ request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id, definition: phase0Definition }, 'definition'],
    [{ request_id: randomUUID(), definition_origin: 'draft', draft_id: draftRecord.draft_id, case_id: draftRecord.case_id }, 'case_id'],
    [{ request_id: randomUUID(), definition_origin: 'unknown', case_id: governedRecord.case_id }, 'definition_origin'],
  ])('rejects invalid replay input %#', async (body, field) => {
    const roots = freshRoots()
    const store = await createEvaluationReplayStore({ roots, adapter: createTrustedAdapter({ roots }) })
    await expect(store.submit(body)).rejects.toMatchObject({ code: 'INVALID_EVALUATION_INPUT', statusCode: 400 })
    await expect(store.submit(body)).rejects.toThrow(new RegExp(field, 'i'))
    expect(await store.list()).toEqual([])
  })

  it('returns created then existing for the same request/body and conflicts on changed content', async () => {
    const roots = freshRoots()
    let finish
    const adapter = createTrustedAdapter({
      roots,
      runCase: (_corpusRoot, suite, definition) => new Promise(resolve => {
        finish = () => resolve(successfulResult(suite, definition))
      }),
    })
    const store = await createEvaluationReplayStore({
      roots, adapter, identity: sequenceIdentity('eval-phase0-idempotent'),
    })
    const body = { request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id }
    const created = await store.submit(body)
    const existing = await store.submit(body)

    expect(created).toMatchObject({ disposition: 'created', job: { run_id: 'eval-phase0-idempotent', status: 'queued' } })
    expect(existing).toMatchObject({ disposition: 'existing', job: { run_id: 'eval-phase0-idempotent' } })
    await expect(store.submit({ request_id: body.request_id, definition_origin: 'draft', draft_id: draftRecord.draft_id }))
      .rejects.toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', statusCode: 409 })
    await vi.waitUntil(() => typeof finish === 'function')
    finish()
    await store.waitForIdle()
    expect(await store.list()).toHaveLength(1)
  })

  it('rejects a request journal redirected to another request durable job', async () => {
    const roots = freshRoots()
    const originalRequest = randomUUID()
    const redirectedRequest = randomUUID()
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }),
      identity: sequenceIdentity('eval-phase0-request-redirect'),
    })
    const body = { definition_origin: 'governed', case_id: governedRecord.case_id }
    const created = await store.submit({ request_id: originalRequest, ...body })
    await waitForTerminal(store, created.job.run_id)
    const requestsRoot = join(roots.stateRoot, 'evaluation-replays', 'requests')
    writeFileSync(join(requestsRoot, `${redirectedRequest}.json`), `${JSON.stringify({
      schema_version: 1,
      request_id: redirectedRequest,
      effect: { kind: 'replay', ...body },
      run_id: created.job.run_id,
    }, null, 2)}\n`)

    await expect(store.submit({ request_id: redirectedRequest, ...body })).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/request.*job|job.*request/i) },
    })
  })

  it('rejects a request journal whose embedded ID differs from its filename', async () => {
    const roots = freshRoots()
    const originalRequest = randomUUID()
    const forgedFilename = randomUUID()
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }),
      identity: sequenceIdentity('eval-phase0-request-filename'),
    })
    const body = { definition_origin: 'governed', case_id: governedRecord.case_id }
    const created = await store.submit({ request_id: originalRequest, ...body })
    await waitForTerminal(store, created.job.run_id)
    const requestsRoot = join(roots.stateRoot, 'evaluation-replays', 'requests')
    writeFileSync(join(requestsRoot, `${forgedFilename}.json`), `${JSON.stringify({
      schema_version: 1,
      request_id: originalRequest,
      effect: { kind: 'replay', ...body },
      run_id: created.job.run_id,
    }, null, 2)}\n`)

    await expect(store.submit({ request_id: forgedFilename, ...body })).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/filename|embedded.*request/i) },
    })
  })

  it('rejects a request journal with an invalid persisted effect schema', async () => {
    const roots = freshRoots()
    const requestId = randomUUID()
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }),
      identity: sequenceIdentity('eval-phase0-request-effect'),
    })
    const body = { request_id: requestId, definition_origin: 'governed', case_id: governedRecord.case_id }
    const created = await store.submit(body)
    await waitForTerminal(store, created.job.run_id)
    const requestPath = join(roots.stateRoot, 'evaluation-replays', 'requests', `${requestId}.json`)
    writeFileSync(requestPath, `${JSON.stringify({
      schema_version: 1,
      request_id: requestId,
      effect: { kind: 'replay', definition_origin: 'governed', case_id: governedRecord.case_id, draft_id: draftRecord.draft_id },
      run_id: created.job.run_id,
    }, null, 2)}\n`)

    await expect(store.submit(body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/request.*schema|effect/i) },
    })
  })

  it('rejects a request whose persisted effect does not match its durable job', async () => {
    const roots = freshRoots()
    const requestId = randomUUID()
    const runId = 'eval-phase0-effect-redirect'
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), identity: sequenceIdentity(runId),
    })
    const body = { request_id: requestId, definition_origin: 'governed', case_id: governedRecord.case_id }
    const created = await store.submit(body)
    await waitForTerminal(store, created.job.run_id)
    const jobPath = join(roots.stateRoot, 'evaluation-replays', 'jobs', `${runId}.json`)
    const job = JSON.parse(readFileSync(jobPath, 'utf8'))
    writeFileSync(jobPath, `${JSON.stringify({ ...job, case_id: 'P0-forged-other-case' }, null, 2)}\n`)

    await expect(store.submit(body)).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/effect.*job|job.*effect|input manifest/i) },
    })
  })

  it('rejects a durable job whose embedded run ID differs from its filename', async () => {
    const roots = freshRoots()
    const runId = 'eval-phase0-job-filename'
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), identity: sequenceIdentity(runId),
    })
    const created = await store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    await waitForTerminal(store, created.job.run_id)
    const jobsRoot = join(roots.stateRoot, 'evaluation-replays', 'jobs')
    const forgedFilename = 'eval-phase0-forged-filename'
    writeFileSync(join(jobsRoot, `${forgedFilename}.json`), readFileSync(join(jobsRoot, `${runId}.json`), 'utf8'))

    await expect(store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/filename|embedded.*run/i) },
    })
  })

  it('rejects a durable job whose run identity is bound to a different suite', async () => {
    const roots = freshRoots()
    const runId = 'eval-phase0-suite-binding'
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), identity: sequenceIdentity(runId),
    })
    const created = await store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    await waitForTerminal(store, created.job.run_id)
    const jobPath = join(roots.stateRoot, 'evaluation-replays', 'jobs', `${runId}.json`)
    const job = JSON.parse(readFileSync(jobPath, 'utf8'))
    writeFileSync(jobPath, `${JSON.stringify({ ...job, suite: 'phase45' }, null, 2)}\n`)

    await expect(store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/job.*schema|suite|run/i) },
    })
  })

  it.each([
    ['base case ID', job => ({ ...job, base_case_id: 'XF-forged-base' })],
    ['base case digest', job => ({ ...job, base_case_digest: `sha256:${'0'.repeat(64)}` })],
    ['missing base case ID', ({ base_case_id: _removed, ...job }) => job],
    ['missing base case digest', ({ base_case_digest: _removed, ...job }) => job],
  ])('rejects a completed draft job whose %s does not exactly match its immutable manifest', async (_label, tamper) => {
    const roots = freshRoots()
    const runId = 'eval-phase45-base-binding'
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), identity: sequenceIdentity(runId),
    })
    const started = await store.submit({
      request_id: randomUUID(), definition_origin: 'draft', draft_id: draftRecord.draft_id,
    })
    await waitForTerminal(store, started.job.run_id)
    const jobPath = join(roots.stateRoot, 'evaluation-replays', 'jobs', `${runId}.json`)
    const job = JSON.parse(readFileSync(jobPath, 'utf8'))
    writeFileSync(jobPath, `${JSON.stringify(tamper(job), null, 2)}\n`)

    await expect(store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/schema|base|manifest|immutable input/i) },
    })
    await expect(createEvaluationReplayStore({ roots, adapter: createTrustedAdapter({ roots }) }))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
  })

  it.each([
    ['base case ID', manifest => ({ ...manifest, base_case_id: 'XF-forged-base' })],
    ['base case digest', manifest => ({ ...manifest, base_case_digest: `sha256:${'0'.repeat(64)}` })],
    ['missing base case ID', ({ base_case_id: _removed, ...manifest }) => manifest],
    ['missing base case digest', ({ base_case_digest: _removed, ...manifest }) => manifest],
  ])('rejects a draft manifest whose %s does not exactly match its durable job', async (_label, tamper) => {
    const roots = freshRoots()
    const runId = 'eval-phase45-manifest-base-binding'
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), identity: sequenceIdentity(runId),
    })
    const started = await store.submit({
      request_id: randomUUID(), definition_origin: 'draft', draft_id: draftRecord.draft_id,
    })
    await waitForTerminal(store, started.job.run_id)
    const manifestPath = join(roots.evaluationRoot, runId, 'input', 'manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    writeFileSync(manifestPath, `${JSON.stringify(tamper(manifest), null, 2)}\n`)

    await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    await expect(createEvaluationReplayStore({ roots, adapter: createTrustedAdapter({ roots }) }))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
  })

  it('rejects a rehashed completed result whose base digest differs from its job and manifest', async () => {
    const roots = freshRoots()
    const runId = 'eval-phase45-result-base-binding'
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), identity: sequenceIdentity(runId),
    })
    const started = await store.submit({
      request_id: randomUUID(), definition_origin: 'draft', draft_id: draftRecord.draft_id,
    })
    const completed = await waitForTerminal(store, started.job.run_id)
    const resultPath = join(completed.output_path, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    const bytes = `${JSON.stringify({ ...result, base_case_digest: `sha256:${'0'.repeat(64)}` }, null, 2)}\n`
    const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`
    writeFileSync(resultPath, bytes)
    writeFileSync(join(completed.output_path, 'result-digest.txt'), `${digest}\n`)
    const jobPath = join(roots.stateRoot, 'evaluation-replays', 'jobs', `${runId}.json`)
    const job = JSON.parse(readFileSync(jobPath, 'utf8'))
    writeFileSync(jobPath, `${JSON.stringify({ ...job, result_digest: digest }, null, 2)}\n`)

    await expect(store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/result|base|artifact/i) },
    })
    await expect(createEvaluationReplayStore({ roots, adapter: createTrustedAdapter({ roots }) }))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
  })

  it('reloads draft-new replays without a base binding and legacy edit results that omit the optional base digest', async () => {
    const newRoots = freshRoots()
    const { base_case_id: _baseId, base_case_digest: _baseDigest, ...draftWithoutBase } = draftRecord
    const newDefinition = { ...phase45Definition, case_id: 'XF-replay-new' }
    const newDraft = {
      ...draftWithoutBase, draft_id: 'draft-xf-new', case_id: newDefinition.case_id,
      definition: newDefinition, definition_digest: definitionDigest(newDefinition),
    }
    const newAdapter = createTrustedAdapter({
      roots: newRoots, drafts: { get: vi.fn(async () => newDraft) },
    })
    const newStore = await createEvaluationReplayStore({
      roots: newRoots, adapter: newAdapter, identity: sequenceIdentity('eval-phase45-draft-new'),
    })
    const newStarted = await newStore.submit({
      request_id: randomUUID(), definition_origin: 'draft', draft_id: newDraft.draft_id,
    })
    const newCompleted = await waitForTerminal(newStore, newStarted.job.run_id)
    expect(newCompleted).not.toHaveProperty('base_case_id')
    expect(newCompleted).not.toHaveProperty('base_case_digest')
    const reloadedNew = await createEvaluationReplayStore({ roots: newRoots, adapter: newAdapter })
    await expect(reloadedNew.get(newCompleted.run_id)).resolves.toMatchObject({ status: 'completed' })

    const legacyRoots = freshRoots()
    const legacyAdapter = createTrustedAdapter({ roots: legacyRoots })
    const legacyStore = await createEvaluationReplayStore({
      roots: legacyRoots, adapter: legacyAdapter, identity: sequenceIdentity('eval-phase45-legacy-result'),
    })
    const legacyStarted = await legacyStore.submit({
      request_id: randomUUID(), definition_origin: 'draft', draft_id: draftRecord.draft_id,
    })
    const legacyCompleted = await waitForTerminal(legacyStore, legacyStarted.job.run_id)
    const resultPath = join(legacyCompleted.output_path, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    const { base_case_digest: _removed, ...legacyResult } = result
    const bytes = `${JSON.stringify(legacyResult, null, 2)}\n`
    const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`
    writeFileSync(resultPath, bytes)
    writeFileSync(join(legacyCompleted.output_path, 'result-digest.txt'), `${digest}\n`)
    const jobPath = join(legacyRoots.stateRoot, 'evaluation-replays', 'jobs', `${legacyCompleted.run_id}.json`)
    const job = JSON.parse(readFileSync(jobPath, 'utf8'))
    writeFileSync(jobPath, `${JSON.stringify({ ...job, result_digest: digest }, null, 2)}\n`)

    await expect(legacyStore.list()).resolves.toEqual([expect.objectContaining({ status: 'completed' })])
    const reloadedLegacy = await createEvaluationReplayStore({ roots: legacyRoots, adapter: legacyAdapter })
    await expect(reloadedLegacy.get(legacyCompleted.run_id)).resolves.toMatchObject({ status: 'completed' })
  })

  it.each(['case_count', 'mutation_count', 'network_attempts'])(
    'rejects a completed replay with negative %s on list and restart',
    async field => {
      const roots = freshRoots()
      const runId = 'eval-phase0-negative-count'
      const store = await createEvaluationReplayStore({
        roots, adapter: createTrustedAdapter({ roots }), identity: sequenceIdentity(runId),
      })
      const started = await store.submit({
        request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
      })
      await waitForTerminal(store, started.job.run_id)
      const jobPath = join(roots.stateRoot, 'evaluation-replays', 'jobs', `${runId}.json`)
      const job = JSON.parse(readFileSync(jobPath, 'utf8'))
      writeFileSync(jobPath, `${JSON.stringify({ ...job, [field]: -1 }, null, 2)}\n`)

      await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
      await expect(createEvaluationReplayStore({ roots, adapter: createTrustedAdapter({ roots }) }))
        .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    },
  )

  it.each([
    ['case count', result => ({
      ...result,
      suites: result.suites.map((suite, index) => index === 0
        ? { ...suite, cases: [...suite.cases, { ...suite.cases[0], case_id: 'P0-forged-extra' }] }
        : suite),
    })],
    ['mutation count', result => ({ ...result, mutations: [{ mutation_id: 'forged-mutation' }] })],
    ['network-attempt count', result => ({ ...result, network_attempts: [{ url: 'https://forged.invalid' }] })],
    ['suite summary', result => ({
      ...result,
      suites: result.suites.map(suite => ({ ...suite, summary: { ...suite.summary, failed: 999 } })),
    })],
    ['case outcome', result => ({
      ...result,
      suites: result.suites.map(suite => ({
        ...suite,
        cases: suite.cases.map(value => ({ ...value, passed: false })),
      })),
    })],
  ])('rejects a rehashed completed result whose %s differs from the durable job', async (_label, tamper) => {
    const roots = freshRoots()
    const runId = 'eval-phase0-result-count-binding'
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), identity: sequenceIdentity(runId),
    })
    const started = await store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    const completed = await waitForTerminal(store, started.job.run_id)
    const resultPath = join(completed.output_path, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    const bytes = `${JSON.stringify(tamper(result), null, 2)}\n`
    const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`
    writeFileSync(resultPath, bytes)
    writeFileSync(join(completed.output_path, 'result-digest.txt'), `${digest}\n`)
    const jobPath = join(roots.stateRoot, 'evaluation-replays', 'jobs', `${runId}.json`)
    const job = JSON.parse(readFileSync(jobPath, 'utf8'))
    writeFileSync(jobPath, `${JSON.stringify({ ...job, result_digest: digest }, null, 2)}\n`)

    await expect(store.list()).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    await expect(createEvaluationReplayStore({ roots, adapter: createTrustedAdapter({ roots }) }))
      .rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
  })

  it('rejects a forged completed job without valid terminal evidence from list results', async () => {
    const roots = freshRoots()
    const store = await createEvaluationReplayStore({ roots, adapter: createTrustedAdapter({ roots }) })
    const runId = 'eval-phase0-forged-completed'
    const created = '2026-08-05T00:00:00.000Z'
    const forged = {
      schema_version: 2,
      run_id: runId,
      request_id: randomUUID(),
      definition_origin: 'governed',
      case_id: governedRecord.case_id,
      suite: 'phase0',
      definition_digest: governedRecord.definition_digest,
      status: 'completed',
      passed: true,
      retryable: false,
      percent: 0,
      progress: [],
      output_path: join(roots.evaluationRoot, runId),
      retry_of: null,
      created_at: created,
      updated_at: created,
      ended_at: null,
      error: null,
    }
    const jobsRoot = join(roots.stateRoot, 'evaluation-replays', 'jobs')
    writeFileSync(join(jobsRoot, `${runId}.json`), `${JSON.stringify(forged, null, 2)}\n`)

    await expect(store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/completed|terminal|job.*schema/i) },
    })
  })

  it('rejects a valid-looking completed job without its immutable input and result artifacts', async () => {
    const roots = freshRoots()
    const store = await createEvaluationReplayStore({ roots, adapter: createTrustedAdapter({ roots }) })
    const runId = 'eval-phase0-forged-artifacts'
    const ended = '2026-08-05T00:00:01.000Z'
    const forged = {
      schema_version: 2,
      run_id: runId,
      request_id: randomUUID(),
      definition_origin: 'governed',
      case_id: governedRecord.case_id,
      suite: 'phase0',
      definition_digest: governedRecord.definition_digest,
      status: 'completed',
      passed: true,
      case_count: 1,
      mutation_count: 0,
      network_attempts: 0,
      result_digest: `sha256:${'f'.repeat(64)}`,
      retryable: false,
      percent: 100,
      progress: [],
      output_path: join(roots.evaluationRoot, runId),
      retry_of: null,
      created_at: '2026-08-05T00:00:00.000Z',
      updated_at: ended,
      ended_at: ended,
      error: null,
    }
    const jobsRoot = join(roots.stateRoot, 'evaluation-replays', 'jobs')
    writeFileSync(join(jobsRoot, `${runId}.json`), `${JSON.stringify(forged, null, 2)}\n`)

    await expect(store.list()).rejects.toMatchObject({
      code: 'EVALUATION_PERSISTENCE_FAILED',
      details: { reason: expect.stringMatching(/input|manifest|result|artifact/i) },
    })
  })

  it('returns a stable global busy error for a different request without treating it as existing', async () => {
    const roots = freshRoots()
    let finish
    const adapter = createTrustedAdapter({
      roots,
      runCase: (_corpusRoot, suite, definition) => new Promise(resolve => {
        finish = () => resolve(successfulResult(suite, definition))
      }),
    })
    const store = await createEvaluationReplayStore({
      roots, adapter,
      identity: sequenceIdentity('eval-phase0-busy-a', 'eval-phase45-busy-b'),
    })
    await store.submit({ request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id })

    await expect(store.submit({ request_id: randomUUID(), definition_origin: 'draft', draft_id: draftRecord.draft_id }))
      .rejects.toMatchObject({
        code: 'EVALUATION_OPERATION_BUSY', statusCode: 409, retryable: true,
        details: { operation_id: 'eval-phase0-busy-a', operation_type: 'evaluation-replay' },
      })
    await vi.waitUntil(() => typeof finish === 'function')
    finish()
    await store.waitForIdle()
    expect(await store.list()).toHaveLength(1)
  })

  it('creates a fresh retry job from infrastructure failure without mutating either input', async () => {
    const roots = freshRoots()
    let calls = 0
    const adapter = createTrustedAdapter({
      roots,
      runCase: async (_corpusRoot, suite, definition) => {
        calls += 1
        if (calls === 1) throw new Error('worker crashed')
        return successfulResult(suite, definition)
      },
    })
    const store = await createEvaluationReplayStore({
      roots, adapter,
      identity: sequenceIdentity('eval-phase45-failed', 'eval-phase45-retry'),
    })
    const original = await store.submit({ request_id: randomUUID(), definition_origin: 'draft', draft_id: draftRecord.draft_id })
    const failed = await waitForTerminal(store, original.job.run_id)
    const originalDefinition = readFileSync(join(failed.output_path, 'input', 'definition.json'), 'utf8')

    expect(failed).toMatchObject({ status: 'failed', retryable: true, error: 'worker crashed' })
    const retried = await store.retry(failed.run_id, { request_id: randomUUID() })
    expect(retried).toMatchObject({ disposition: 'created', job: { run_id: 'eval-phase45-retry', retry_of: failed.run_id } })
    const completed = await waitForTerminal(store, retried.job.run_id)
    expect(completed).toMatchObject({ status: 'completed', retryable: false, retry_of: failed.run_id })
    expect(readFileSync(join(failed.output_path, 'input', 'definition.json'), 'utf8')).toBe(originalDefinition)
    expect(readFileSync(join(completed.output_path, 'input', 'definition.json'), 'utf8')).toBe(originalDefinition)
    await expect(store.retry(completed.run_id, { request_id: randomUUID() }))
      .rejects.toMatchObject({ code: 'REPLAY_NOT_RETRYABLE', statusCode: 422 })
  })

  it('appends one stable Activity event only after durable completion and repairs an interrupted append', async () => {
    const roots = freshRoots()
    const observed = []
    let failOnce = true
    let store
    const persistActivity = vi.fn(async event => {
      observed.push({ event, job: await store.get(event.run_id) })
      if (failOnce) { failOnce = false; throw new Error('activity interrupted') }
      return event
    })
    store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), persistActivity,
      identity: sequenceIdentity('eval-phase0-activity'),
    })
    const body = { request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id }
    const started = await store.submit(body)
    await expect(store.waitForIdle()).rejects.toThrow(/activity interrupted/)
    expect(await store.get(started.job.run_id)).toMatchObject({ status: 'completed' })

    expect(observed[0].job).toMatchObject({ status: 'completed', result_digest: expect.stringMatching(/^sha256:/) })
    expect(observed[0].event).toMatchObject({
      event_id: 'journey:evaluation-replay:eval-phase0-activity',
      type: 'evaluation.replay.completed', run_id: 'eval-phase0-activity',
    })
    const existing = await store.submit(body)
    expect(existing.disposition).toBe('existing')
    expect(persistActivity).toHaveBeenCalledTimes(2)
    expect(persistActivity.mock.calls[1][0]).toEqual(persistActivity.mock.calls[0][0])
    await expect(store.waitForIdle()).resolves.toBeUndefined()
  })

  it('keeps durable completion when lease release repeatedly fails and observes the background failure', async () => {
    const roots = freshRoots()
    const release = vi.fn(async () => { throw new Error('injected lease release failure') })
    const operationLock = {
      inspect: vi.fn(async () => ({ owner: null, state: 'absent' })),
      reclaimStale: vi.fn(),
      acquire: vi.fn(async () => ({ owner: { operation_id: 'eval-phase0-release-failed' }, release })),
    }
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), operationLock,
      identity: sequenceIdentity('eval-phase0-release-failed'),
    })
    const unhandled = []
    const observeUnhandled = error => unhandled.push(error)
    process.on('unhandledRejection', observeUnhandled)

    try {
      const started = await store.submit({
        request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
      })
      await expect(store.waitForIdle()).rejects.toThrow(/lease release failure/)
      await new Promise(resolve => setImmediate(resolve))

      expect(await store.get(started.job.run_id)).toMatchObject({ status: 'completed', retryable: false })
      expect(release).toHaveBeenCalledTimes(2)
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', observeUnhandled)
    }
  })

  it('retries the original lease cleanup before a later replay acquires the global operation lock', async () => {
    const roots = freshRoots()
    const events = []
    const releaseAttempts = new Map()
    let activeOwner = null
    const operationLock = {
      inspect: vi.fn(async () => ({ owner: null, state: 'absent' })),
      reclaimStale: vi.fn(),
      acquire: vi.fn(async ({ runId, operation }) => {
        events.push(`acquire:${runId}`)
        if (activeOwner) {
          const error = new Error('operation lock remains busy')
          error.owner = activeOwner
          throw error
        }
        activeOwner = { operation_id: runId, operation_type: operation }
        return {
          owner: activeOwner,
          release: async () => {
            const attempt = (releaseAttempts.get(runId) ?? 0) + 1
            releaseAttempts.set(runId, attempt)
            events.push(`release:${runId}:${attempt}`)
            if (runId === 'eval-phase0-cleanup-first' && attempt <= 2) {
              throw new Error('transient lease cleanup failure')
            }
            if (activeOwner?.operation_id === runId) activeOwner = null
          },
        }
      }),
    }
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), operationLock,
      identity: sequenceIdentity('eval-phase0-cleanup-first', 'eval-phase0-cleanup-second'),
    })
    const first = await store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    await expect(store.waitForIdle()).rejects.toMatchObject({
      code: 'EVALUATION_REPLAY_LEASE_RELEASE_FAILED',
    })
    expect(await store.get(first.job.run_id)).toMatchObject({ status: 'completed', retryable: false })

    const second = await store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    expect(second).toMatchObject({ disposition: 'created', job: { run_id: 'eval-phase0-cleanup-second' } })
    expect(events.indexOf('release:eval-phase0-cleanup-first:3'))
      .toBeLessThan(events.indexOf('acquire:eval-phase0-cleanup-second'))
    expect(await waitForTerminal(store, second.job.run_id)).toMatchObject({ status: 'completed' })
    await expect(store.waitForIdle()).resolves.toBeUndefined()
  })

  it('surfaces persistent same-token cleanup failure before another lock acquisition', async () => {
    const roots = freshRoots()
    const release = vi.fn(async () => { throw new Error('lease cleanup remains unavailable') })
    const operationLock = {
      inspect: vi.fn(async () => ({ owner: null, state: 'absent' })),
      reclaimStale: vi.fn(),
      acquire: vi.fn(async ({ runId }) => ({ owner: { operation_id: runId }, release })),
    }
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), operationLock,
      identity: sequenceIdentity('eval-phase0-cleanup-persistent', 'eval-phase0-must-not-acquire'),
    })
    const first = await store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    await expect(store.waitForIdle()).rejects.toMatchObject({
      code: 'EVALUATION_REPLAY_LEASE_RELEASE_FAILED',
    })

    await expect(store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })).rejects.toMatchObject({
      code: 'EVALUATION_REPLAY_CLEANUP_FAILED', statusCode: 409, retryable: true,
      details: {
        run_id: first.job.run_id,
        reason: 'lease cleanup remains unavailable',
      },
    })
    expect(operationLock.acquire).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledTimes(3)
    expect(await store.get(first.job.run_id)).toMatchObject({ status: 'completed', retryable: false })
  })

  it.each([
    ['submit', 'adapter preparation'],
    ['submit', 'input persistence'],
    ['submit', 'job persistence'],
    ['submit', 'request persistence'],
    ['retry', 'adapter preparation'],
    ['retry', 'input persistence'],
    ['retry', 'job persistence'],
    ['retry', 'request persistence'],
  ])('retains the exact lease cleanup after %s %s failure', async (operation, failurePoint) => {
    const roots = freshRoots()
    const priorRunId = `eval-phase0-prior-${failurePoint.split(' ')[0]}`
    if (operation === 'retry') {
      const seed = await createEvaluationReplayStore({
        roots,
        adapter: createTrustedAdapter({ roots, runCase: async () => { throw new Error('seed retryable failure') } }),
        identity: sequenceIdentity(priorRunId),
      })
      const started = await seed.submit({
        request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
      })
      await expect(waitForTerminal(seed, started.job.run_id)).resolves.toMatchObject({ status: 'failed', retryable: true })
    }
    const suffix = `${operation}-${failurePoint.split(' ')[0]}`
    const attemptRunId = `eval-phase0-${suffix}-failed`
    const nextRunId = `eval-phase0-${suffix}-next`
    const requestId = randomUUID()
    const trusted = createTrustedAdapter({ roots })
    let failPreparation = failurePoint === 'adapter preparation'
    const prepareOnce = method => async input => {
      if (failPreparation) {
        failPreparation = false
        throw new Error(`injected ${operation} preparation failure`)
      }
      return trusted[method](input)
    }
    const adapter = failurePoint === 'adapter preparation'
      ? { ...trusted, [operation === 'submit' ? 'prepare' : 'prepareRetry']: prepareOnce(operation === 'submit' ? 'prepare' : 'prepareRetry') }
      : trusted
    const obstructedPath = failurePoint === 'input persistence'
      ? join(roots.evaluationRoot, attemptRunId)
      : failurePoint === 'job persistence'
        ? join(roots.stateRoot, 'evaluation-replays', 'jobs', `${attemptRunId}.json`)
        : failurePoint === 'request persistence'
          ? join(roots.stateRoot, 'evaluation-replays', 'requests', `${requestId}.json`)
          : null
    const events = []
    let activeOwner = null
    let firstLease
    const retainedRelease = vi.fn(async () => {
      events.push('release:original')
      if (retainedRelease.mock.calls.length === 1) throw new Error('injected lease release failure')
      activeOwner = null
    })
    const replacementRelease = vi.fn(async () => { events.push('release:replacement') })
    const operationLock = {
      inspect: vi.fn(async () => ({ owner: null, state: 'absent' })),
      reclaimStale: vi.fn(),
      acquire: vi.fn(async ({ runId }) => {
        events.push(`acquire:${runId}`)
        if (activeOwner) {
          const error = new Error('operation lock remains busy')
          error.owner = activeOwner
          throw error
        }
        activeOwner = { operation_id: runId, operation_type: 'evaluation-replay' }
        if (!firstLease) {
          if (obstructedPath) {
            mkdirSync(obstructedPath, { recursive: true })
            if (failurePoint === 'input persistence') writeFileSync(join(obstructedPath, 'operator-owned'), 'occupied\n')
          }
          firstLease = { owner: activeOwner, release: retainedRelease }
          return firstLease
        }
        return { owner: activeOwner, release: async () => { activeOwner = null } }
      }),
    }
    const store = await createEvaluationReplayStore({
      roots, adapter, operationLock, identity: sequenceIdentity(attemptRunId, nextRunId),
    })

    const failed = operation === 'submit'
      ? store.submit({ request_id: requestId, definition_origin: 'governed', case_id: governedRecord.case_id })
      : store.retry(priorRunId, { request_id: requestId })
    const failure = await failed.catch(error => error)

    expect(failure).toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    expect(failure.message).not.toContain('lease release')
    expect(failure.details?.reason ?? '').not.toContain('lease release')
    expect(retainedRelease).toHaveBeenCalledTimes(1)
    if (failurePoint === 'job persistence') rmSync(obstructedPath, { recursive: true, force: true })
    firstLease.release = replacementRelease

    const next = await store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    expect(next).toMatchObject({ disposition: 'created', job: { run_id: nextRunId } })
    expect(events.lastIndexOf('release:original')).toBeLessThan(events.indexOf(`acquire:${nextRunId}`))
    expect(retainedRelease).toHaveBeenCalledTimes(2)
    expect(replacementRelease).not.toHaveBeenCalled()
    await expect(waitForTerminal(store, next.job.run_id)).resolves.toMatchObject({ status: 'completed' })
  })

  it('blocks a later submit with structured cleanup failure without mutating the failed durable job', async () => {
    const roots = freshRoots()
    const firstRunId = 'eval-phase0-request-persistence-cleanup'
    const requestId = randomUUID()
    const release = vi.fn(async () => { throw new Error('lease cleanup remains unavailable') })
    const blockedRequestPath = join(roots.stateRoot, 'evaluation-replays', 'requests', `${requestId}.json`)
    let activeOwner = null
    let obstructionInstalled = false
    const operationLock = {
      inspect: vi.fn(async () => ({ owner: null, state: 'absent' })),
      reclaimStale: vi.fn(),
      acquire: vi.fn(async ({ runId }) => {
        if (activeOwner) {
          const error = new Error('operation lock remains busy')
          error.owner = activeOwner
          throw error
        }
        activeOwner = { operation_id: runId, operation_type: 'evaluation-replay' }
        if (!obstructionInstalled) {
          mkdirSync(blockedRequestPath)
          obstructionInstalled = true
        }
        return { owner: activeOwner, release }
      }),
    }
    const store = await createEvaluationReplayStore({
      roots, adapter: createTrustedAdapter({ roots }), operationLock,
      identity: sequenceIdentity(firstRunId, 'eval-phase0-must-not-acquire-after-persistence'),
    })

    await expect(store.submit({
      request_id: requestId, definition_origin: 'governed', case_id: governedRecord.case_id,
    })).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    const durableFailure = await store.get(firstRunId)

    await expect(store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })).rejects.toMatchObject({
      code: 'EVALUATION_REPLAY_CLEANUP_FAILED', statusCode: 409, retryable: true,
      details: { run_id: firstRunId, reason: 'lease cleanup remains unavailable' },
    })
    expect(operationLock.acquire).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledTimes(2)
    expect(await store.get(firstRunId)).toEqual(durableFailure)
  })

  it('reports execution, terminalization, and repeated release failures together', async () => {
    const initial = { run_id: 'eval-phase0-compound-failure', progress: [] }
    const persistence = {
      saveJob: vi.fn()
        .mockResolvedValueOnce({ ...initial, status: 'running' })
        .mockRejectedValueOnce(new Error('terminal persistence unavailable')),
      getJob: vi.fn(async () => ({ ...initial, status: 'running' })),
    }
    const adapter = { execute: vi.fn(async () => { throw new Error('worker execution failed') }) }
    const release = vi.fn(async () => { throw new Error('lease store unavailable') })
    const execute = createReplayExecutor({ persistence, adapter, persistActivity: vi.fn(), now: () => new Date(0) })

    await expect(execute(initial, { release })).rejects.toSatisfy(error => {
      const messages = [error, ...(error.errors ?? [])]
        .flatMap(value => [value.message, ...(value.errors ?? []).map(nested => nested.message)])
        .join(' ')
      return messages.includes('worker execution failed')
        && messages.includes('terminal persistence unavailable')
        && messages.includes('lease store unavailable')
    })
    expect(release).toHaveBeenCalledTimes(2)
  })

  it('terminalizes a job when request journaling fails and permits immediate retry from immutable input', async () => {
    const roots = freshRoots()
    let failOnce = true
    const runCase = vi.fn(async (_corpusRoot, suite, definition) => successfulResult(suite, definition))
    const store = await createEvaluationReplayStore({
      roots,
      adapter: createTrustedAdapter({ roots, runCase }),
      identity: sequenceIdentity('eval-phase0-partial', 'eval-phase0-partial-retry'),
      afterJobPersisted: async () => {
        if (!failOnce) return
        failOnce = false
        throw new Error('injected request journal failure')
      },
    })
    const body = { request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id }

    await expect(store.submit(body)).rejects.toMatchObject({ code: 'EVALUATION_PERSISTENCE_FAILED' })
    const failed = await store.get('eval-phase0-partial')
    expect(failed).toMatchObject({
      status: 'failed', retryable: true, error: expect.stringMatching(/request journal failure/),
    })
    expect((await store.list()).filter(job => ['queued', 'running'].includes(job.status))).toEqual([])
    expect(await store.submit(body)).toMatchObject({
      disposition: 'existing', job: { run_id: failed.run_id, status: 'failed', retryable: true },
    })
    const retried = await store.retry(failed.run_id, { request_id: randomUUID() })
    expect(retried).toMatchObject({
      disposition: 'created', job: { run_id: 'eval-phase0-partial-retry', retry_of: failed.run_id },
    })
    expect(await waitForTerminal(store, retried.job.run_id)).toMatchObject({ status: 'completed' })
    expect(runCase).toHaveBeenCalledTimes(1)
  })

  it('does not complete or append Activity until the full artifact set publishes atomically', async () => {
    const roots = freshRoots()
    let failOnce = true
    const persistActivity = vi.fn()
    const adapter = createTrustedAdapter({
      roots,
      hooks: {
        beforeArtifactPublish: async () => {
          if (!failOnce) return
          failOnce = false
          throw new Error('injected artifact publication failure')
        },
      },
    })
    const store = await createEvaluationReplayStore({
      roots, adapter, persistActivity,
      identity: sequenceIdentity('eval-phase0-publish-failed', 'eval-phase0-publish-retry'),
    })
    const started = await store.submit({
      request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    const failed = await waitForTerminal(store, started.job.run_id)

    expect(failed).toMatchObject({ status: 'failed', retryable: true, error: expect.stringMatching(/publication failure/) })
    expect(persistActivity).not.toHaveBeenCalled()
    for (const name of ['result.json', 'result-digest.txt', 'eval-report.md', 'eval-report.html', 'traces', 'artifacts']) {
      expect(existsSync(join(failed.output_path, name))).toBe(false)
    }

    const retried = await store.retry(failed.run_id, { request_id: randomUUID() })
    const completed = await waitForTerminal(store, retried.job.run_id)
    expect(completed).toMatchObject({ status: 'completed', result_digest: expect.stringMatching(/^sha256:/) })
    expect(persistActivity).toHaveBeenCalledTimes(1)
    for (const name of ['result.json', 'result-digest.txt', 'eval-report.md', 'eval-report.html', 'traces', 'artifacts']) {
      expect(existsSync(join(completed.output_path, name))).toBe(true)
    }
  })

  it('confines a malicious draft case trace without weakening the canonical case ID', async () => {
    const roots = freshRoots()
    const caseId = '../../../escaped-by-trace'
    const maliciousDraft = {
      ...draftRecord,
      draft_id: 'draft-trace-traversal',
      case_id: caseId,
      definition: { ...phase45Definition, case_id: caseId },
    }
    const adapter = createTrustedAdapter({
      roots,
      drafts: { get: vi.fn(async () => maliciousDraft) },
      runCase: async (_corpusRoot, suite, definition) => {
        const result = successfulResult(suite, definition)
        return {
          ...result,
          suites: [{ ...result.suites[0], cases: [{ ...result.suites[0].cases[0], trace: { ranked: [] } }] }],
        }
      },
    })
    const store = await createEvaluationReplayStore({
      roots, adapter, identity: sequenceIdentity('eval-phase45-trace-traversal'),
    })

    const started = await store.submit({
      request_id: randomUUID(), definition_origin: 'draft', draft_id: maliciousDraft.draft_id,
    })
    const completed = await waitForTerminal(store, started.job.run_id)

    expect(completed).toMatchObject({ status: 'completed', case_id: caseId })
    expect(existsSync(join(roots.evaluationRoot, 'escaped-by-trace.json'))).toBe(false)
    const traceNames = readdirSync(join(completed.output_path, 'traces'))
    expect(traceNames).toEqual([expect.stringMatching(/^case-[a-f0-9]{64}\.json$/)])
    expect(JSON.parse(readFileSync(join(completed.output_path, 'result.json'), 'utf8')).suites[0].cases[0].case_id).toBe(caseId)
  })
})

describe('evaluation replay startup reconciliation', () => {
  const seedActiveJob = async ({ roots, adapter, runId, requestId, status }) => {
    await adapter.prepare({
      runId, requestId,
      request: { definition_origin: 'governed', case_id: governedRecord.case_id },
    })
    const created = '2026-08-05T00:00:00.000Z'
    const job = {
      schema_version: 2, run_id: runId, request_id: requestId,
      definition_origin: 'governed', case_id: governedRecord.case_id,
      suite: 'phase0', definition_digest: governedRecord.definition_digest,
      status, retryable: false, percent: status === 'running' ? 25 : 0, progress: [],
      output_path: join(roots.evaluationRoot, runId), retry_of: null,
      created_at: created, updated_at: created, ended_at: null, error: null,
    }
    const jobsRoot = join(roots.stateRoot, 'evaluation-replays', 'jobs')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(jobsRoot, { recursive: true })
    writeFileSync(join(jobsRoot, `${runId}.json`), `${JSON.stringify(job, null, 2)}\n`)
    return job
  }

  it('surfaces a repeated Activity outage on startup and repairs from the completed job later', async () => {
    const roots = freshRoots()
    const adapter = createTrustedAdapter({ roots })
    let failuresRemaining = 2
    const persistActivity = vi.fn(async event => {
      if (failuresRemaining > 0) {
        failuresRemaining -= 1
        throw new Error('activity store unavailable')
      }
      return event
    })
    const body = { request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id }
    const first = await createEvaluationReplayStore({
      roots, adapter, persistActivity, identity: sequenceIdentity('eval-phase0-activity-recovery'),
    })
    const started = await first.submit(body)
    await expect(first.waitForIdle()).rejects.toThrow(/activity store unavailable/)
    expect(await first.get(started.job.run_id)).toMatchObject({ status: 'completed' })

    await expect(createEvaluationReplayStore({ roots, adapter, persistActivity }))
      .rejects.toThrow(/activity store unavailable/)
    const recovered = await createEvaluationReplayStore({ roots, adapter, persistActivity })

    expect(await recovered.get(started.job.run_id)).toMatchObject({ status: 'completed' })
    expect(persistActivity).toHaveBeenCalledTimes(3)
    expect(persistActivity.mock.calls[2][0]).toEqual(persistActivity.mock.calls[0][0])
  })

  it('skips startup activity reconciliation for already durable completed replays', async () => {
    const roots = freshRoots()
    const adapter = createTrustedAdapter({ roots })
    const runId = 'eval-phase0-complete'
    const requestId = randomUUID()
    const created = '2026-08-05T00:00:00.000Z'
    const ended = '2026-08-05T00:00:01.000Z'
    const outputPath = join(roots.evaluationRoot, runId)

    await adapter.prepare({ runId, requestId, request: { definition_origin: 'governed', case_id: governedRecord.case_id } })
    const result = {
      ...successfulResult('phase0', phase0Definition),
      definition_origin: 'governed',
      definition_digest: governedRecord.definition_digest,
      request_id: requestId,
    }
    const resultText = `${JSON.stringify(result, null, 2)}\n`
    const resultDigest = `sha256:${createHash('sha256').update(resultText).digest('hex')}`
    writeFileSync(join(outputPath, 'result.json'), resultText)
    writeFileSync(join(outputPath, 'result-digest.txt'), `${resultDigest}\n`)

    const jobsRoot = join(roots.stateRoot, 'evaluation-replays', 'jobs')
    mkdirSync(jobsRoot, { recursive: true })
    writeFileSync(join(jobsRoot, `${runId}.json`), `${JSON.stringify({
      schema_version: 2, run_id: runId, request_id: requestId,
      definition_origin: 'governed', case_id: governedRecord.case_id,
      suite: 'phase0', definition_digest: governedRecord.definition_digest,
      status: 'completed', retryable: false, percent: 100, progress: [],
      output_path: outputPath, retry_of: null,
      created_at: created, updated_at: ended, ended_at: ended, error: null,
      passed: true, case_count: 1, mutation_count: 0, network_attempts: 0, result_digest: resultDigest,
      activity_pending: false,
    }, null, 2)}\n`)
    const persistActivity = vi.fn(async () => { throw new Error('activity store unavailable') })
    const operationLock = {
      inspect: vi.fn(async () => ({ state: 'absent', owner: null })),
      reclaimStale: vi.fn(async () => Object.freeze({ state: 'absent', owner: null, reclaimed: false })),
    }

    await expect(createEvaluationReplayStore({ roots, adapter, persistActivity, operationLock }))
      .resolves.toBeTypeOf('object')
    expect(persistActivity).not.toHaveBeenCalled()
  })

  it.each([
    ['dead owner', null],
    ['process-start-mismatched owner', 'different-start'],
  ])('reclaims a %s and marks queued/running input-preserving jobs interrupted', async (_label, observedStart) => {
    const roots = freshRoots()
    const adapter = createTrustedAdapter({ roots })
    const requestId = randomUUID()
    const seeded = await seedActiveJob({ roots, adapter, runId: 'eval-phase0-orphan', requestId, status: 'running' })
    const beforeDefinition = readFileSync(join(seeded.output_path, 'input', 'definition.json'), 'utf8')
    const lock = createSyncOperationLock({
      syncRoot: roots.stateRoot, host: 'local-test', pid: 4242,
      processStart: 'original-start', readProcessStart: async () => observedStart,
      processIsAlive: () => false,
    })
    await lock.acquire({ runId: seeded.run_id, mode: 'start', operation: 'evaluation-replay' })

    const store = await createEvaluationReplayStore({ roots, adapter, operationLock: lock })
    const interrupted = await store.get(seeded.run_id)

    expect(interrupted).toMatchObject({
      status: 'interrupted', retryable: true,
      error: expect.stringMatching(/restart|owner/i),
    })
    expect(readFileSync(join(seeded.output_path, 'input', 'definition.json'), 'utf8')).toBe(beforeDefinition)
    expect(await lock.current()).toBe(null)
    const existing = await store.submit({
      request_id: requestId, definition_origin: 'governed', case_id: governedRecord.case_id,
    })
    expect(existing).toMatchObject({
      disposition: 'existing', job: { run_id: seeded.run_id, status: 'interrupted' },
    })
  })

  it('preserves a verifiably live owner and leaves its active job untouched', async () => {
    const roots = freshRoots()
    const adapter = createTrustedAdapter({ roots })
    const seeded = await seedActiveJob({
      roots, adapter, runId: 'eval-phase0-live', requestId: randomUUID(), status: 'queued',
    })
    const lock = createSyncOperationLock({
      syncRoot: roots.stateRoot, host: 'local-test', pid: 4343,
      processStart: 'same-start', readProcessStart: async () => 'same-start',
      processIsAlive: () => true,
    })
    await lock.acquire({ runId: seeded.run_id, mode: 'start', operation: 'evaluation-replay' })

    const store = await createEvaluationReplayStore({ roots, adapter, operationLock: lock })

    expect(await store.get(seeded.run_id)).toMatchObject({ status: 'queued', retryable: false })
    expect(await lock.current()).toMatchObject({
      operation_id: seeded.run_id, operation_type: 'evaluation-replay',
      host: 'local-test', pid: 4343, process_start: 'same-start',
    })
    await expect(store.submit({ request_id: randomUUID(), definition_origin: 'governed', case_id: governedRecord.case_id }))
      .rejects.toMatchObject({ code: 'EVALUATION_OPERATION_BUSY' })
  })

  it('does not report a stale owner reclaimed when a replacement wins the ownership race', async () => {
    const roots = freshRoots()
    mkdirSync(roots.stateRoot, { recursive: true })
    const lockPath = join(roots.stateRoot, 'operation.lock')
    const oldOwner = {
      schema_version: 2, operation_id: 'old-operation', operation_type: 'evaluation-replay',
      run_id: 'old-operation', mode: 'start', host: 'local-test', pid: 4444,
      process_start: 'old-start', token: 'old-token', acquired_at: '2026-08-05T00:00:00.000Z',
    }
    const replacement = {
      ...oldOwner, operation_id: 'replacement-operation', run_id: 'replacement-operation',
      pid: 4555, process_start: 'replacement-start', token: 'replacement-token',
    }
    writeFileSync(lockPath, `${JSON.stringify(oldOwner)}\n`)
    const lock = createSyncOperationLock({
      syncRoot: roots.stateRoot, host: 'local-test', pid: 4666, processStart: 'caller-start',
      readProcessStart: async pid => {
        if (pid === oldOwner.pid) {
          unlinkSync(lockPath)
          writeFileSync(lockPath, `${JSON.stringify(replacement)}\n`)
          return null
        }
        return pid === replacement.pid ? replacement.process_start : null
      },
      processIsAlive: pid => pid === replacement.pid,
    })

    const result = await lock.reclaimStale()

    expect(result.reclaimed).toBe(false)
    expect(await lock.current()).toMatchObject({ operation_id: replacement.operation_id, token: replacement.token })
  })
})
