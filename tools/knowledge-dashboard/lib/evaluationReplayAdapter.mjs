import {
  definitionDigest,
  normalizeEvaluationCaseDefinition,
} from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import {
  runOfflineCase,
  writeEvaluationArtifacts,
} from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/suiteRunner.mjs'
import { EvaluationError } from './evaluationErrors.mjs'
import { persistReplayInput, readReplayInput, suiteDefinitionBinding } from './evaluationReplayInput.mjs'

const serialized = value => `${JSON.stringify(value, null, 2)}\n`
const persistenceError = (message, error) => error instanceof EvaluationError
  ? error
  : new EvaluationError('EVALUATION_PERSISTENCE_FAILED', message, {
      details: { reason: error instanceof Error ? error.message : String(error) },
    })

const governedSource = async (catalog, caseId) => {
  const record = await catalog.dossier(caseId)
  const definition = normalizeEvaluationCaseDefinition(record.suite, record.definition)
  return Object.freeze({
    suite: record.suite, definition, definition_origin: 'governed',
    case_id: record.case_id, definition_digest: definitionDigest(definition),
  })
}

const draftSource = async (drafts, draftId) => {
  const record = await drafts.get(draftId)
  if (record.schema_version !== 2 || record.replay_eligibility?.eligible !== true) {
    const refusal = record.replay_eligibility?.refusal
    throw new EvaluationError(refusal?.code ?? 'INVALID_EVALUATION_INPUT', refusal?.message ?? 'Evaluation draft cannot be replayed', {
      statusCode: 400, details: refusal?.details ?? { draft_id: draftId },
    })
  }
  const definition = normalizeEvaluationCaseDefinition(record.target_suite, record.definition)
  return Object.freeze({
    suite: record.target_suite, definition, definition_origin: 'draft',
    case_id: record.case_id, draft_id: record.draft_id,
    definition_digest: definitionDigest(definition),
    ...(record.base_case_id ? { base_case_id: record.base_case_id, base_case_digest: record.base_case_digest } : {}),
  })
}

const manifestFor = ({ source, requestId, runnerVersion }) => Object.freeze({
  schema_version: 1,
  suite: source.suite,
  definition_origin: source.definition_origin,
  case_id: source.case_id,
  ...(source.draft_id ? { draft_id: source.draft_id } : {}),
  definition_digest: source.definition_digest,
  suite_definition_binding: suiteDefinitionBinding(source.suite, source.definition_digest),
  ...(source.base_case_id ? { base_case_id: source.base_case_id, base_case_digest: source.base_case_digest } : {}),
  source_snapshot_id: source.definition.source_snapshot_id,
  knowledge_snapshot_id: source.definition.knowledge_snapshot_id,
  runner_version: runnerVersion,
  request_id: requestId,
})

const resultSummary = (result, digest) => ({
  result_digest: `sha256:${digest.replace(/^sha256:/, '')}`,
  passed: result.passed,
  case_count: result.suites.flatMap(suite => suite.cases ?? []).length,
  mutation_count: result.mutations.length,
  network_attempts: result.network_attempts.length,
})

export function createEvaluationReplayAdapter({
  roots, catalog, drafts, runnerVersion = 'knowledge-corpus-v1',
  runCase = runOfflineCase, writeArtifacts = writeEvaluationArtifacts, hooks = {},
}) {
  const resolveSource = request => request.definition_origin === 'governed'
    ? governedSource(catalog, request.case_id)
    : draftSource(drafts, request.draft_id)
  const prepare = async ({ runId, requestId, request, source: suppliedSource }) => {
    try {
      const source = suppliedSource ?? await resolveSource(request)
      const manifest = manifestFor({ source, requestId, runnerVersion })
      await persistReplayInput({
        evaluationRoot: roots.evaluationRoot, runId,
        definitionText: serialized(source.definition), manifest,
      })
      return Object.freeze({ manifest, definition: source.definition })
    } catch (error) { throw persistenceError('Unable to prepare evaluation replay', error) }
  }
  const prepareRetry = async ({ runId, requestId, retryOf }) => {
    const prior = await readReplayInput({ evaluationRoot: roots.evaluationRoot, runId: retryOf })
    const manifest = Object.freeze({ ...prior.manifest, request_id: requestId, retry_of: retryOf })
    await persistReplayInput({
      evaluationRoot: roots.evaluationRoot, runId,
      definitionText: prior.definitionText, manifest,
    })
    return Object.freeze({ manifest, definition: prior.definition })
  }
  const execute = async ({ runId, update }) => {
    const input = await readReplayInput({ evaluationRoot: roots.evaluationRoot, runId })
    await update({ phase: 'case', percent: 25, completed: 0, total: 1 })
    const evaluated = await runCase(roots.corpusRoot, input.manifest.suite, input.definition)
    if (evaluated.suite !== input.manifest.suite || evaluated.definition_digest !== input.manifest.definition_digest) {
      throw new EvaluationError('EVALUATION_PERSISTENCE_FAILED', 'Evaluation runner result does not match immutable input')
    }
    const result = Object.freeze({
      ...evaluated,
      suite: input.manifest.suite,
      definition_origin: input.manifest.definition_origin,
      definition_digest: input.manifest.definition_digest,
      ...(input.manifest.draft_id ? { draft_id: input.manifest.draft_id } : {}),
      ...(input.manifest.base_case_digest ? { base_case_digest: input.manifest.base_case_digest } : {}),
      request_id: input.manifest.request_id,
      ...(input.manifest.retry_of ? { retry_of: input.manifest.retry_of } : {}),
    })
    await update({ phase: 'artifacts', percent: 90, completed: 1, total: 1 })
    const digest = await writeArtifacts(input.runRoot, result, {
      beforePublish: hooks.beforeArtifactPublish,
    })
    return Object.freeze({
      ...resultSummary(result, digest),
      suite: input.manifest.suite,
      definition_origin: input.manifest.definition_origin,
      definition_digest: input.manifest.definition_digest,
      request_id: input.manifest.request_id,
      ...(input.manifest.draft_id ? { draft_id: input.manifest.draft_id } : {}),
      ...(input.manifest.base_case_digest ? { base_case_digest: input.manifest.base_case_digest } : {}),
      ...(input.manifest.retry_of ? { retry_of: input.manifest.retry_of } : {}),
      manifest: input.manifest,
    })
  }
  return Object.freeze({ resolve: resolveSource, prepare, prepareRetry, execute, readInput: runId => readReplayInput({ evaluationRoot: roots.evaluationRoot, runId }) })
}
