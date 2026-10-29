import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { loadCaseFile } from './caseLoader.mjs'
import { createNetworkGuard } from './networkGuard.mjs'
import {
  definitionDigest,
  normalizeEvaluationCaseDefinition,
  RETRIEVAL_SUITES,
} from './evaluationCaseDefinition.mjs'
import { summarizeRetrievalCases, runMutationCases } from './evaluationSuite.mjs'
import { runGoldenSuite } from './goldenSuite.mjs'
import { renderHtmlReport, renderMarkdownReport } from './reportBuilder.mjs'
import { stableDigest, stableStringify } from './suite.mjs'
import { publishEvaluationArtifacts, publishEvaluationFile } from './evaluationArtifactPublisher.mjs'

const retrievalDefinition = (corpusRoot, suite) => loadCaseFile(join(corpusRoot, 'cases', `${suite}-retrieval.json`))

const assertRetrievalSuite = (suite) => {
  if (!RETRIEVAL_SUITES.includes(suite)) throw new Error(`unsupported retrieval suite: ${suite}`)
}

async function evaluateRequested(corpusRoot, requested) {
  const names = requested === 'all'
    ? ['phase0', 'phase45', 'golden']
    : requested === 'retrieval-all' ? ['phase0', 'phase45'] : [requested]
  const definitions = await Promise.all(names.filter((name) => name !== 'golden').map((name) => retrievalDefinition(corpusRoot, name)))
  const retrieval = definitions.map((definition) => summarizeRetrievalCases(definition.suite, definition.cases))
  const golden = names.includes('golden') ? [await runGoldenSuite(corpusRoot)] : []
  const mutations = runMutationCases(definitions.flatMap(({ cases }) => cases))
  return { suites: [...retrieval, ...golden], mutations }
}

const evaluateSingleCase = (suite, value) => {
  const definition = normalizeEvaluationCaseDefinition(suite, value)
  return {
    definition_digest: definitionDigest(definition),
    suites: [summarizeRetrievalCases(suite, [definition])],
    mutations: runMutationCases([definition]),
  }
}

const suitePassed = ({ suites, mutations, network_attempts: attempts }) => (
  suites.every(({ summary }) => summary.failed === 0 && (summary.not_evaluated ?? 0) === 0)
  && mutations.every(({ mutation_detected: detected }) => detected)
  && attempts.length === 0
)

const traceCases = (result) => result.suites.flatMap((suite) => suite.cases
  .filter(({ trace }) => trace)
  .map((record) => ({ id: record.case_id, trace: record.trace })))
const legacyTraceId = id => typeof id === 'string'
  && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)
  && Buffer.byteLength(id) <= 180
  && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id)
const traceName = id => legacyTraceId(id)
  ? `${id}.json`
  : `case-${createHash('sha256').update(id).digest('hex')}.json`
const traceArtifacts = result => {
  const owners = new Map()
  return Object.fromEntries(traceCases(result).map(({ id, trace }) => {
    const name = traceName(id)
    if (owners.has(name)) throw new Error(`Trace artifact collision: ${id} and ${owners.get(name)} map to ${name}`)
    owners.set(name, id)
    return [name, stableStringify(trace)]
  }))
}

export async function runOfflineSuite(corpusRoot, requested) {
  const guard = createNetworkGuard()
  const evaluated = await guard.run(() => evaluateRequested(corpusRoot, requested))
  const result = {
    schema_version: 1,
    suite: requested,
    offline: true,
    ...evaluated,
    network_attempts: guard.attempts(),
  }
  return { ...result, passed: suitePassed(result) }
}

export async function runOfflineCase(_corpusRoot, suite, definition) {
  assertRetrievalSuite(suite)
  const guard = createNetworkGuard()
  const evaluated = await guard.run(() => evaluateSingleCase(suite, definition))
  const result = {
    schema_version: 1,
    suite,
    offline: true,
    ...evaluated,
    network_attempts: guard.attempts(),
  }
  return { ...result, passed: suitePassed(result) }
}

export async function writeEvaluationArtifacts(outputDir, result, {
  beforePublish = async () => {}, afterLegacyPointer = async () => {},
  beforePointerSwitch = async () => {}, afterPointerSwitch = async () => {},
} = {}) {
  const digest = stableDigest(result)
  const markdown = renderMarkdownReport(result.suites, result.mutations, result.network_attempts)
  const html = renderHtmlReport(result.suites, result.mutations, result.network_attempts)
  await publishEvaluationArtifacts({
    outputDir,
    files: {
      'result.json': stableStringify(result),
      'result-digest.txt': `${digest}\n`,
      'eval-report.md': markdown,
      'eval-report.html': html,
    },
    traces: traceArtifacts(result),
    beforePublish,
    afterLegacyPointer,
    beforePointerSwitch,
    afterPointerSwitch,
  })
  if (result.suite === 'all') await publishEvaluationFile(resolve(outputDir, '..', 'case-matrix.html'), html)
  return digest
}
