import { mkdir, writeFile } from 'node:fs/promises'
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
  suites.every(({ summary }) => summary.failed === 0)
  && mutations.every(({ mutation_detected: detected }) => detected)
  && attempts.length === 0
)

const traceCases = (result) => result.suites.flatMap((suite) => suite.cases
  .filter(({ trace }) => trace)
  .map((record) => ({ id: record.case_id, trace: record.trace })))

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

export async function writeEvaluationArtifacts(outputDir, result) {
  const tracesDir = resolve(outputDir, 'traces')
  const digest = stableDigest(result)
  const markdown = renderMarkdownReport(result.suites, result.mutations, result.network_attempts)
  const html = renderHtmlReport(result.suites, result.mutations, result.network_attempts)
  await Promise.all([mkdir(outputDir, { recursive: true }), mkdir(tracesDir, { recursive: true })])
  await Promise.all([
    writeFile(resolve(outputDir, 'result.json'), stableStringify(result)),
    writeFile(resolve(outputDir, 'result-digest.txt'), `${digest}\n`),
    writeFile(resolve(outputDir, 'eval-report.md'), markdown),
    writeFile(resolve(outputDir, 'eval-report.html'), html),
    ...traceCases(result).map(({ id, trace }) => writeFile(resolve(tracesDir, `${id}.json`), stableStringify(trace))),
  ])
  if (result.suite === 'all') await writeFile(resolve(outputDir, '..', 'case-matrix.html'), html)
  return digest
}
