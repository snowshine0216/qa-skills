import { createServer } from 'node:http'
import { access, readFile, readdir } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createArtifactReader, goldenReferenceEntries } from './lib/artifactReader.mjs'
import { createGoldenPlanCatalog } from './lib/goldenPlanCatalog.mjs'
import { createReferenceReader, referenceId } from './lib/referenceReader.mjs'
import { createCliEvaluationAdapter, createFixtureEvaluationAdapter } from './lib/evalRunAdapter.mjs'
import { createEvaluationRunRegistry } from './lib/evalRunRegistry.mjs'
import { createEvaluationCatalog } from './lib/evaluationCatalog.mjs'
import { createEvaluationDraftStore } from './lib/evaluationDraftStore.mjs'
import { createEvaluationReplayAdapter } from './lib/evaluationReplayAdapter.mjs'
import { createEvaluationReplayStore } from './lib/evaluationReplayStore.mjs'
import { createEvaluationPromotionStore } from './lib/evaluationPromotionStore.mjs'
import { asEvaluationReadError, EvaluationError, evaluationErrorEnvelope } from './lib/evaluationErrors.mjs'
import { createGovernanceContext } from './lib/governanceContext.mjs'
import { governanceGetRoute, governanceMutationRoute } from './lib/governanceRoutes.mjs'
import { readEvalArtifact, readEvalCase, readOptionalEvalInventory, readEvalRun } from './lib/evalReader.mjs'
import { appendFeedback, readFeedback } from './lib/feedbackStore.mjs'
import { createFeedbackRequestStore } from './lib/feedbackRequestStore.mjs'
import { createRetrievalFeedbackRequestStore } from './lib/retrievalFeedbackRequestStore.mjs'
import { normalizeRetrievalFeedback } from './lib/retrievalFeedbackModel.mjs'
import { readRelease } from './lib/releaseReader.mjs'
import { retrieveInventory } from './lib/retrievalLab.mjs'
import { createCliSyncAdapter, createDiscoveryAdapter, createFixtureSyncAdapter } from './lib/syncRunAdapter.mjs'
import { createSyncOperationLock } from './lib/syncOperationLock.mjs'
import { createSyncRunRegistry } from './lib/syncRunRegistry.mjs'
import { buildSummary, publicArtifact } from './lib/viewModels.mjs'
import { createDashboardRoots } from './lib/dashboardRoots.mjs'
import { EVALUATION_DRAFT_BODY_LIMIT, MUTATION_BODY_LIMIT, readMutationBody } from './lib/requestBody.mjs'
import { renderPreviewContent } from './lib/markdownPreview.mjs'

const TOOL_ROOT = dirname(fileURLToPath(import.meta.url))
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const STATIC_ASSETS = new Set([
  'index.html', 'app.js', 'api.js', 'theme-bootstrap.js', 'theme.js', 'viewState.js', 'inventoryStatusPresentation.js',
  'renderShared.js', 'renderInventory.js', 'renderEvidence.js', 'renderEvaluation.js', 'renderGoldenPlans.js', 'renderGoldenPlanDetail.js', 'renderRetrieval.js', 'renderActivity.js', 'renderSync.js', 'renderGovernance.js', 'renderArtifactDetail.js', 'renderModal.js', 'renderReviewCenter.js', 'reviewCenterPresentation.js', 'render.js', 'focusManager.js',
  'artifactModalController.js', 'reviewCenterController.js', 'reviewCenterInlineState.js', 'reviewCenterPreviewController.js', 'reviewCenterSubmissionController.js', 'reviewCenterBindings.js', 'dashboardEventWiring.js', 'dashboardJobsController.js', 'dashboardJobActions.js', 'dashboardJobEvaluationActions.js', 'dashboardJobLoadController.js', 'dashboardJobPolling.js', 'dashboardJobSources.js', 'dashboardJobState.js', 'dashboardJobSyncActions.js', 'syncPresentation.js', 'governanceController.js', 'supportModalController.js', 'evaluationLifecycleController.js', 'evaluationDraftState.js', 'renderEvaluationLifecycle.js', 'operationState.js',
  'favicon.svg', 'theme.css', 'styles.css', 'components.css', 'modal.css', 'responsive.css', 'assets/fonts.css',
  'assets/fonts/bricolage-grotesque-latin-400.woff2', 'assets/fonts/bricolage-grotesque-latin-500.woff2',
  'assets/fonts/source-code-pro-latin-400.woff2', 'assets/fonts/source-code-pro-latin-500.woff2',
])
const json = (response, status, body) => { response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); response.end(JSON.stringify(body)) }
const exactKeys = (value, keys) => Object.keys(value).every(key => keys.includes(key))
const exists = async path => { try { await access(path); return true } catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false; throw error } }
const uniqueReferences = entries => [...new Map(entries.map(entry => [entry.id, entry])).values()]
const goldenDetailWithReferences = detail => Object.freeze({
  ...detail,
  components: Object.freeze(detail.components.map(component => Object.freeze({
    ...component,
    reference_id: ['available', 'truncated'].includes(component.state)
      ? referenceId('golden', join(detail.case.path, component.name))
      : null,
  }))),
})
const evaluationRead = async (response, operation) => {
  try { return json(response, 200, await operation()) } catch (error) {
    const result = asEvaluationReadError(error)
    return json(response, result.statusCode, evaluationErrorEnvelope(result))
  }
}
const publicReplayJob = ({ activity_pending: activityPending, ...job }) => activityPending
  ? { ...job, status: 'running' }
  : job

const mutationInputError = (message, evaluation) => evaluation
  ? new EvaluationError('INVALID_EVALUATION_INPUT', message, { statusCode: 400 })
  : new Error(message)
const feedbackStale = message => Object.assign(new Error(message), { code: 'FEEDBACK_STALE' })
const assertMutation = (request, evaluation = false) => {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw mutationInputError('Mutation requests require application/json', evaluation)
  }
  let origin
  try { origin = new URL(request.headers.origin ?? 'http://invalid') } catch {
    throw mutationInputError('Mutation origin is not allowed', evaluation)
  }
  if (!['127.0.0.1', 'localhost'].includes(origin.hostname) || origin.host !== request.headers.host) {
    throw mutationInputError('Mutation origin is not allowed', evaluation)
  }
}

const routeSegments = pathname => pathname.split('/').filter(Boolean).map(decodeURIComponent)

async function createContext({
  roots, syncMode, feedbackRequestOptions = {}, retrievalFeedbackRequestOptions = {}, evaluationDraftOptions = {},
  evaluationReplayOptions = {}, evaluationPromotionOptions = {}, evaluationJobOptions = {}, goldenPlanOptions = {},
}) {
  const config = JSON.parse(await readFile(join(roots.configRoot, 'confluence-sources.json'), 'utf8'))
  const configured = config.sources.map(source => ({ source_id: source.id, release: source.pilot_release }))
  const adapter = syncMode === 'fixture'
    ? { start: createFixtureSyncAdapter(), discover: createDiscoveryAdapter({ configured }) }
    : createCliSyncAdapter({ roots, sources: config.sources })
  const evaluationAdapter = evaluationJobOptions.adapter
    ?? (syncMode === 'fixture' ? createFixtureEvaluationAdapter() : createCliEvaluationAdapter(roots))
  const operationLock = createSyncOperationLock({ syncRoot: roots.stateRoot })
  const partitionRootProvider = () => releasePartitions({ roots, config })
  const artifacts = createArtifactReader({
    repoRoot: roots.mainRoot, knowledgeRoot: roots.knowledgeRoot, sourceId: config.default_source,
    syncRoot: roots.syncRoot,
    partitionRootProvider: async () => (await partitionRootProvider()).filter(item => item.partitionRoot).map(item => ({
      sourceId: item.source.id, release: item.release, root: item.partitionRoot,
    })),
  })
  const goldens = createGoldenPlanCatalog({
    manifestPath: join(roots.mainRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases', 'golden-plans.json'),
    repoRoot: roots.mainRoot,
    ...goldenPlanOptions,
  })
  const governance = await createGovernanceContext({ roots, artifactReader: artifacts })
  const fixtureCases = await exists(join(roots.evaluationRoot, 'phase0.json'))
  const caseRoot = fixtureCases ? roots.evaluationRoot : join(roots.mainRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases')
  const evaluations = createEvaluationCatalog({ caseRoot, knowledgeRoot: roots.knowledgeRoot, evaluationRoot: roots.evaluationRoot })
  const evaluationDrafts = createEvaluationDraftStore({
    ...evaluationDraftOptions, stateRoot: roots.stateRoot, catalog: evaluations,
    persistActivity: governance.journal.append,
  })
  const {
    runCase, writeArtifacts, runnerVersion,
    persistActivity: replayActivity = governance.journal.append,
    ...evaluationReplayStoreOptions
  } = evaluationReplayOptions
  const evaluationReplays = await createEvaluationReplayStore({
    ...evaluationReplayStoreOptions,
    roots,
    adapter: createEvaluationReplayAdapter({
      roots: {
        ...roots,
        corpusRoot: join(roots.mainRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus'),
      },
      catalog: evaluations,
      drafts: evaluationDrafts,
      ...(runCase ? { runCase } : {}),
      ...(writeArtifacts ? { writeArtifacts } : {}),
      ...(runnerVersion ? { runnerVersion } : {}),
    }),
    persistActivity: replayActivity,
    operationLock,
  })
  const evaluationPromotions = await createEvaluationPromotionStore({
    ...evaluationPromotionOptions,
    stateRoot: roots.stateRoot,
    drafts: evaluationDrafts,
    replays: evaluationReplays,
    catalog: evaluations,
    persistActivity: evaluationPromotionOptions.persistActivity ?? governance.journal.append,
  })
  const references = createReferenceReader(uniqueReferences([
    ...await artifacts.referenceEntries(), ...await evaluations.referenceEntries(),
    ...await goldenReferenceEntries({
      catalog: goldens, repoRoot: goldenPlanOptions.repoRoot ?? roots.mainRoot,
      previewLimit: goldenPlanOptions.previewLimit ?? 512 * 1024,
    }),
  ]))
  const registry = await createSyncRunRegistry({ roots, configured, adapter, journal: governance.syncJournal, operationLock })
  const evaluationRegistry = await createEvaluationRunRegistry({ roots, adapter: evaluationAdapter, journal: governance.journal, operationLock })
  const feedbackRoot = join(roots.stateRoot, 'feedback')
  const feedbackRequests = createFeedbackRequestStore({
    ...feedbackRequestOptions,
    root: join(feedbackRoot, 'requests'),
    persistFeedback: input => appendFeedback(feedbackRoot, input),
    persistActivity: governance.journal.append,
  })
  const retrievalFeedbackRequests = createRetrievalFeedbackRequestStore({
    ...retrievalFeedbackRequestOptions,
    root: join(feedbackRoot, 'retrieval-requests'),
    retrieve: async input => retrieveInventory({
      artifactReader: artifacts,
      inventory: await governance.projectedInventory(),
      ...input,
    }),
    persistFeedback: input => appendFeedback(feedbackRoot, input),
    persistActivity: governance.journal.append,
  })
  return {
    roots,
    repoRoot: roots.mainRoot,
    evaluationRoot: roots.evaluationRoot,
    knowledgeRoot: roots.knowledgeRoot,
    config,
    registry,
    evaluationRegistry,
    evaluations,
    evaluationDrafts,
    evaluationReplays,
    evaluationPromotions,
    artifacts,
    goldens,
    references,
    ...governance,
    feedbackRoot,
    feedbackRequests,
    retrievalFeedbackRequests,
    partitionRootProvider,
    waitForIdle: () => Promise.all([
      registry.waitForIdle(), evaluationRegistry.waitForIdle(), evaluationReplays.waitForIdle(),
    ]),
  }
}

const partitionRoot = context => join(context.roots.outputRoot, 'strategy-knowledge', 'confluence-sync', 'staging')
const releaseFolder = source => {
  try { return new RegExp(source.release_folder_pattern ?? '^\\d{2}[._]\\d{2}(?:\\s+Feature QA Summary)?$') }
  catch { return /^$./ }
}
const releasePartitions = async context => Promise.all(context.config.sources.map(async source => {
  const root = join(partitionRoot(context), source.id)
  const releases = await readdir(root, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const discovered = releases.filter(item => item.isDirectory() && releaseFolder(source).test(item.name)).map(item => item.name)
  const configured = [...new Set([...discovered, source.pilot_release])].sort()
  return configured.map(release => ({ source, release, partitionRoot: discovered.includes(release) ? join(root, release) : null }))
})).then(groups => groups.flat())

// Provider contract: returns { source, release, partitionRoot } records; null means legacy pilot data.
async function readAll(context) {
  const releases = await Promise.all((await context.partitionRootProvider()).map(({ source, release, partitionRoot: selectedPartition }) => readRelease({
    repoRoot: context.repoRoot, knowledgeRoot: context.knowledgeRoot, sourceId: source.id, release,
    ...(selectedPartition ? { partitionRoot: selectedPartition } : {}),
  })))
  const [artifacts, evalInventory, syncRuns, rawFeedback, reviewCenter] = await Promise.all([
    context.projectedInventory(), readOptionalEvalInventory(context), context.registry.list(), readFeedback(context.feedbackRoot), context.reviewCenter(),
  ])
  const feedback = await feedbackWithCurrentDigests(context, rawFeedback)
  return { releases, artifacts, evalInventory, syncRuns, feedback, reviewCenter, roots: context.roots }
}

const feedbackWithCurrentDigests = async (context, events = null) => {
  const feedback = events ?? await readFeedback(context.feedbackRoot)
  const currentDigests = new Map(await Promise.all([...new Set(feedback.map(event => event.artifact_id))].map(async id => {
    try { return [id, (await context.artifacts.inventoryPreview(id)).digest] } catch { return [id, null] }
  })))
  return readFeedback(context.feedbackRoot, currentDigests)
}

async function apiRoute(request, response, url, context) {
  const parts = routeSegments(url.pathname)
  if (request.method === 'GET' && url.pathname === '/api/summary') return json(response, 200, buildSummary(await readAll(context)))
  if (request.method === 'GET' && url.pathname === '/api/releases') return json(response, 200, { releases: (await readAll(context)).releases })
  if (request.method === 'GET' && parts[1] === 'releases' && parts.length === 4) {
    const release = (await readAll(context)).releases.find(item => item.source_id === parts[2] && item.release === parts[3])
    if (!release) throw new Error(`Unknown release "${parts[2]}/${parts[3]}"`)
    return json(response, 200, release)
  }
  if (request.method === 'GET' && parts[1] === 'releases' && parts.length === 3) {
    const matches = (await readAll(context)).releases.filter(item => item.release === parts[2])
    if (matches.length === 0) throw new Error(`Unknown release "${parts[2]}"`)
    if (matches.length > 1) throw new Error(`Ambiguous release "${parts[2]}"; use /api/releases/:sourceId/:release`)
    const [release] = matches
    return json(response, 200, release)
  }
  if (request.method === 'GET' && url.pathname === '/api/artifacts') return json(response, 200, { artifacts: (await context.projectedInventory()).map(publicArtifact) })
  if (request.method === 'GET' && url.pathname === '/api/golden-plans') return json(response, 200, await context.goldens.list())
  if (request.method === 'GET' && parts[1] === 'golden-plans' && parts.length === 3) return json(response, 200, goldenDetailWithReferences(await context.goldens.get(parts[2])))
  if (request.method === 'GET' && parts[1] === 'artifacts' && parts.at(-1) === 'preview') {
    const preview = await context.artifacts.inventoryPreview(parts[2])
    const review = await context.decisions.artifactState(parts[2])
    await context.journal.append({
      type: 'artifact.previewed', actor: 'local-operator', summary: `Previewed ${preview.artifact_id}`,
      artifact_id: preview.artifact_id, artifact_digest: preview.digest,
    })
    return json(response, 200, { ...preview, ...renderPreviewContent(preview), review: review.review })
  }
  if (request.method === 'GET' && parts[1] === 'artifacts' && parts.length === 3) return json(response, 200, publicArtifact(await context.artifacts.inventoryGet(parts[2])))
  if (request.method === 'GET' && parts[1] === 'references' && parts.length === 3) {
    const offset = url.searchParams.has('offset') ? Number(url.searchParams.get('offset')) : 0
    const limit = url.searchParams.has('length') ? Number(url.searchParams.get('length')) : 64 * 1024
    return json(response, 200, await context.references.read(parts[2], { offset, limit }))
  }
  if (request.method === 'GET' && url.pathname === '/api/eval-runs') return json(response, 200, await readOptionalEvalInventory(context))
  if (request.method === 'GET' && url.pathname === '/api/evaluation-suites') return evaluationRead(response, () => context.evaluations.list())
  if (request.method === 'GET' && url.pathname === '/api/evaluation-cases') return evaluationRead(response, async () => ({ cases: (await context.evaluations.list()).cases }))
  if (request.method === 'GET' && parts[1] === 'evaluation-cases' && parts.length === 3) return evaluationRead(response, () => context.evaluations.dossier(parts[2]))
  if (request.method === 'GET' && url.pathname === '/api/evaluation-drafts') return evaluationRead(response, async () => ({ drafts: await context.evaluationDrafts.list() }))
  if (request.method === 'GET' && parts[1] === 'evaluation-drafts' && parts.length === 3) return evaluationRead(response, () => context.evaluationDrafts.get(parts[2]))
  if (request.method === 'GET' && url.pathname === '/api/evaluation-replays') return evaluationRead(response, async () => ({ jobs: (await context.evaluationReplays.list()).map(publicReplayJob) }))
  if (request.method === 'GET' && parts[1] === 'evaluation-replays' && parts.length === 3) return evaluationRead(response, async () => publicReplayJob(await context.evaluationReplays.get(parts[2])))
  if (request.method === 'GET' && url.pathname === '/api/evaluation-promotions') return evaluationRead(response, () => context.evaluationPromotions.listResult())
  if (request.method === 'GET' && parts[1] === 'evaluation-promotions' && parts.length === 3) return evaluationRead(response, () => context.evaluationPromotions.get(parts[2]))
  if (request.method === 'GET' && url.pathname === '/api/evaluation-jobs') return json(response, 200, { jobs: await context.evaluationRegistry.list() })
  if (request.method === 'GET' && parts[1] === 'evaluation-jobs' && parts.length === 3) return json(response, 200, await context.evaluationRegistry.get(parts[2]))
  if (request.method === 'GET' && parts[1] === 'eval-runs' && parts[3] === 'artifacts') return json(response, 200, await readEvalArtifact({ ...context, runId: parts[2], kind: parts[4] }))
  if (request.method === 'GET' && parts[1] === 'eval-runs' && parts.length === 3) return json(response, 200, await readEvalRun({ ...context, runId: parts[2] }))
  if (request.method === 'GET' && parts[1] === 'eval-runs' && parts[3] === 'cases') return json(response, 200, await readEvalCase({ ...context, runId: parts[2], caseId: parts[4] }))
  if (request.method === 'GET' && url.pathname === '/api/feedback') return json(response, 200, { events: await feedbackWithCurrentDigests(context) })
  if (request.method === 'GET' && url.pathname === '/api/retrieval-feedback') return json(response, 200, normalizeRetrievalFeedback(await readFeedback(context.feedbackRoot)))
  if (request.method === 'GET' && parts[1] === 'sync-runs' && parts.length === 3) return json(response, 200, await context.registry.get(parts[2]))
  if (request.method === 'GET' && url.pathname === '/api/sync-runs') return json(response, 200, { runs: await context.registry.list() })
  if (request.method === 'GET' && url.pathname === '/api/sync-scan') return json(response, 200, await context.registry.scanAll())
  const governed = await governanceGetRoute({ request, url, parts, context })
  if (governed) return json(response, governed.status, governed.body)
  return mutationRoute(request, response, url, parts, context)
}

async function mutationRoute(request, response, url, parts, context) {
  if (request.method !== 'POST') return json(response, 404, { error: 'Not found' })
  const evaluationRequest = url.pathname === '/api/evaluation-drafts' || url.pathname === '/api/evaluation-replays'
    || (parts[1] === 'evaluation-replays' && parts[3] === 'retry')
    || (parts[1] === 'evaluation-drafts' && parts[3] === 'promotions')
    || (parts[1] === 'evaluation-promotions' && parts[3] === 'decisions')
  const evaluationDraftRequest = url.pathname === '/api/evaluation-drafts'
  assertMutation(request, evaluationRequest)
  const body = await readMutationBody(request, {
    limitBytes: evaluationDraftRequest ? EVALUATION_DRAFT_BODY_LIMIT : MUTATION_BODY_LIMIT,
    evaluation: evaluationRequest,
  })
  const governed = await governanceMutationRoute({ request, url, parts, body, context })
  if (governed) return json(response, governed.status, governed.body)
  if (url.pathname === '/api/evaluation-jobs') {
    if (!exactKeys(body, ['suite']) || !body.suite) throw new Error('Evaluation accepts only one supported suite')
    return json(response, 202, await context.evaluationRegistry.start(body))
  }
  if (url.pathname === '/api/evaluation-drafts') return json(response, 201, await context.evaluationDrafts.save(body))
  if (url.pathname === '/api/evaluation-replays') {
    const result = await context.evaluationReplays.submit(body)
    return json(response, result.disposition === 'created' ? 202 : 200, { ...result, job: publicReplayJob(result.job) })
  }
  if (parts[1] === 'evaluation-replays' && parts[3] === 'retry' && parts.length === 4) {
    const result = await context.evaluationReplays.retry(parts[2], body)
    return json(response, result.disposition === 'created' ? 202 : 200, { ...result, job: publicReplayJob(result.job) })
  }
  if (parts[1] === 'evaluation-drafts' && parts[3] === 'promotions' && parts.length === 4) {
    const result = await context.evaluationPromotions.create(parts[2], body)
    return json(response, result.disposition === 'created' ? 201 : 200, result)
  }
  if (parts[1] === 'evaluation-promotions' && parts[3] === 'decisions' && parts.length === 4) {
    const result = await context.evaluationPromotions.decide(parts[2], body)
    return json(response, result.disposition === 'created' ? 201 : 200, result)
  }
  if (url.pathname === '/api/sync-runs') {
    return json(response, 202, await context.registry.startScope(body))
  }
  if (parts[1] === 'sync-runs' && ['resume', 'retry-failed'].includes(parts[3])) {
    if (!body || Array.isArray(body) || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).length > 0) throw new Error('Sync resume/retry accepts exact body {}')
    const run = parts[3] === 'resume' ? await context.registry.resume(parts[2]) : await context.registry.retryFailed(parts[2])
    return json(response, 202, run)
  }
  if (url.pathname === '/api/retrieval-lab') {
    if (!exactKeys(body, ['query', 'limit']) || !body.query) throw new Error('Retrieval accepts only query and limit')
    return json(response, 200, await retrieveInventory({
      artifactReader: context.artifacts,
      inventory: await context.projectedInventory(),
      query: body.query,
      limit: body.limit ?? 5,
    }))
  }
  if (url.pathname === '/api/retrieval-feedback') {
    let result
    try { result = await context.retrievalFeedbackRequests.submit(body) } catch (error) {
      if (!error.code && /Retrieval feedback|Retrieved result/i.test(error.message)) error.code = 'INVALID_RETRIEVAL_FEEDBACK'
      throw error
    }
    return json(response, result.disposition === 'created' ? 201 : 200, result)
  }
  if (url.pathname === '/api/feedback') {
    if (!exactKeys(body, ['request_id', 'artifact_id', 'artifact_digest', 'reviewer', 'note'])) throw new Error('Feedback contains unknown fields')
    return json(response, 201, await context.feedbackRequests.submit(body, {
      validateNew: async requestBody => {
        const state = await context.transitions.artifactState(requestBody.artifact_id)
        if (state.artifact.digest !== requestBody.artifact_digest) throw feedbackStale('Artifact digest is stale')
        return { submission_status: state.review.status, source_path: state.artifact.path }
      },
    }))
  }
  return json(response, 404, { error: 'Not found' })
}

async function handler(request, response, context) {
  try {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname.startsWith('/api/')) return await apiRoute(request, response, url, context)
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (!STATIC_ASSETS.has(name)) return json(response, 404, { error: 'Not found' })
    const body = await readFile(join(context.roots.codeRoot, 'tools', 'knowledge-dashboard', 'static', name))
    response.writeHead(200, {
      'content-type': MIME[extname(name)],
      'content-security-policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    }); response.end(body)
  } catch (error) {
    if (error instanceof EvaluationError) return json(response, error.statusCode, evaluationErrorEnvelope(error))
    const missing = /^(Unknown (artifact|reference|release|review bundle|sync run|Golden Plan case)|Unknown evaluation (run|job|case|artifact) ")/i.test(error.message)
    const status = error.code === 'SYNC_DISCOVERY_FAILED' || error.code === 'DUPLICATE_SYNC_TARGET' ? 502
      : ['ACTIVE_SYNC_OPERATION', 'NO_SYNC_TARGETS', 'STALE_RELEASE_SCOPE', 'NO_ELIGIBLE_SYNC_TARGETS', 'RETRIEVAL_RESULT_STALE', 'REQUEST_ID_CONFLICT', 'FEEDBACK_STALE', 'REVIEW_STALE', 'REVIEW_PROMOTION_CONFLICT', 'REVIEW_REQUEST_CONFLICT'].includes(error.code) || /(active sync|request ID conflict)/i.test(error.message) ? 409 : missing ? 404 : 400
    json(response, status, {
      error: error.message,
      ...(error.code ? {
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
        ...(error.diagnostics ? { diagnostics: error.diagnostics } : {}),
      } : {}),
    })
  }
}

const resolveServerRoots = testRoots => testRoots ?? createDashboardRoots({ codeRoot: join(TOOL_ROOT, '..', '..') })

export async function startServer({
  testRoots, port = 4319, syncMode = 'cli', feedbackRequestOptions,
  retrievalFeedbackRequestOptions,
  evaluationDraftOptions, evaluationReplayOptions, evaluationPromotionOptions, evaluationJobOptions, goldenPlanOptions,
} = {}) {
  const context = await createContext({
    roots: resolveServerRoots(testRoots), syncMode, feedbackRequestOptions, retrievalFeedbackRequestOptions,
    evaluationDraftOptions, evaluationReplayOptions, evaluationPromotionOptions, evaluationJobOptions, goldenPlanOptions,
  })
  const server = createServer((request, response) => void handler(request, response, context))
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  server.waitForIdle = context.waitForIdle
  const close = server.close.bind(server)
  server.close = callback => close(async error => {
    try { await context.waitForIdle(); callback?.(error) } catch (waitError) { callback?.(waitError) }
  })
  return server
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log('Usage: strategy-knowledge dashboard [--port N]\n\nStarts the configured releases, knowledge artifacts, evaluations, retrieval lab, and feedback dashboard on 127.0.0.1 (default port 4319).')
    process.exit(0)
  }
  const portIndex = process.argv.indexOf('--port')
  const port = portIndex === -1 ? 4319 : Number(process.argv[portIndex + 1])
  startServer({ port })
    .then(() => console.log(`Knowledge dashboard: http://127.0.0.1:${port}`))
    .catch(error => { console.error(`Knowledge dashboard failed to start: ${error.message}`); process.exitCode = 1 })
}
