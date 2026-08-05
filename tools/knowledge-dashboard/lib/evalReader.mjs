import { createHash } from 'node:crypto'
import { access, readdir, readFile, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'

const RESULT_SCHEMA = 1
const MAX_RESULT_BYTES = 2 * 1024 * 1024
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const exists = async path => {
  try { await access(path); return true } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const diagnostic = (runId, code, message) => ({ run_id: runId, code, message })
const rootFrom = ({ evaluationRoot }) => {
  if (!evaluationRoot) throw new Error('Evaluation root is required')
  return evaluationRoot
}

const artifactRows = async root => {
  const candidates = [
    ['json', 'result.json'], ['markdown', 'eval-report.md'], ['html', 'eval-report.html'], ['digest', 'result-digest.txt'],
  ]
  return (await Promise.all(candidates.map(async ([kind, name]) =>
    await exists(join(root, name)) ? { kind, name } : null))).filter(Boolean)
}

const importMetadata = async root => {
  try {
    const value = JSON.parse(await readFile(join(root, 'import-metadata.json'), 'utf8'))
    return value.imported === true ? { imported: true, policy: value.policy } : {}
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
}
const nestedSuiteIds = result => Array.isArray(result?.suites) ? result.suites.map(suite => suite?.suite) : []
export const isCurrentRetrievalResult = result => {
  const nested = nestedSuiteIds(result)
  if (['phase0', 'phase45'].includes(result?.suite)) return nested.length === 1 && nested[0] === result.suite
  return result?.suite === 'retrieval-all'
    && nested.length === 2
    && nested.includes('phase0')
    && nested.includes('phase45')
}
const classifyRun = (result, metadata) => ({
  ...metadata,
  current_retrieval: isCurrentRetrievalResult(result),
  ...(result?.suite === 'all'
    && nestedSuiteIds(result).includes('golden')
    ? { 'legacy-mixed': true }
    : {}),
})

const validateResult = result => {
  if (result?.schema_version !== RESULT_SCHEMA) return 'UNSUPPORTED_SCHEMA'
  if (!Array.isArray(result.suites) || !Array.isArray(result.network_attempts) || !Array.isArray(result.mutations)) return 'INVALID_RESULT'
  const validSuite = suite => suite && typeof suite === 'object'
    && (suite.cases === undefined || (Array.isArray(suite.cases) && suite.cases.every(testCase => testCase && typeof testCase === 'object' && typeof testCase.case_id === 'string')))
  if (!result.suites.every(validSuite)) return 'INVALID_RESULT'
  return null
}

const summarize = async (root, result) => {
  const cases = result.suites.flatMap(suite => suite.cases ?? [])
  const modified = (await stat(join(root, 'result.json'))).mtime.toISOString()
  return {
    run_id: basename(root),
    suite: result.suite,
    passed: result.passed,
    offline: result.offline,
    network_attempts: result.network_attempts.length,
    case_count: cases.length,
    passed_cases: cases.filter(item => item.passed).length,
    candidate_cases: cases.filter(item => item.candidate === true || item.status === 'candidate').length,
    mutation_count: result.mutations.length,
    modified_at: modified,
    artifacts: await artifactRows(root),
    ...classifyRun(result, await importMetadata(root)),
  }
}

const inspectRunUnsafe = async root => {
  const runId = basename(root)
  if (!RUN_ID.test(runId)) return { issue: diagnostic(runId, 'INVALID_RUN_ID', 'run directory name is not addressable') }
  const resultPath = join(root, 'result.json')
  if (!await exists(resultPath)) return { issue: diagnostic(runId, 'RESULT_MISSING', 'result.json is missing') }
  let bytes
  let result
  try {
    if ((await stat(resultPath)).size > MAX_RESULT_BYTES) {
      return { issue: diagnostic(runId, 'RESULT_TOO_LARGE', `result.json exceeds ${MAX_RESULT_BYTES} bytes`) }
    }
    bytes = await readFile(resultPath)
    result = JSON.parse(bytes.toString('utf8'))
  } catch (error) {
    return { issue: diagnostic(runId, 'INVALID_JSON', `result.json is invalid: ${error.message}`) }
  }
  const validation = validateResult(result)
  if (validation) return { issue: diagnostic(runId, validation, `result schema ${result.schema_version ?? 'missing'} is not supported`) }
  const digestPath = join(root, 'result-digest.txt')
  if (!await exists(digestPath)) return { issue: diagnostic(runId, 'DIGEST_MISSING', 'result-digest.txt is missing') }
  const expected = (await readFile(digestPath, 'utf8')).trim().replace(/^sha256:/, '')
  if (expected !== sha256(bytes)) return { issue: diagnostic(runId, 'DIGEST_MISMATCH', 'result digest does not match result.json') }
  return { run: await summarize(root, result) }
}

const inspectRun = async root => {
  try { return await inspectRunUnsafe(root) } catch (error) {
    return { issue: diagnostic(basename(root), 'RUN_UNREADABLE', error.message) }
  }
}

export async function readEvalInventory(context) {
  const evaluationRoot = rootFrom(context)
  let entries
  try {
    entries = await readdir(evaluationRoot, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return { state: 'not-run', runs: [], diagnostics: [] }
    throw new Error(`EVAL_ROOT_UNREADABLE: ${evaluationRoot}: ${error.message}`)
  }
  const directories = entries.filter(entry => entry.isDirectory()).map(entry => join(evaluationRoot, entry.name))
  if (directories.length === 0) return { state: 'not-run', runs: [], diagnostics: [] }
  const inspected = await Promise.all(directories.map(inspectRun))
  const runs = inspected.flatMap(item => item.run ? [item.run] : [])
    .sort((left, right) => right.modified_at.localeCompare(left.modified_at))
  const diagnostics = inspected.flatMap(item => item.issue ? [item.issue] : [])
  return { state: runs.length ? 'ready' : 'no-valid-runs', runs, diagnostics }
}

export const listEvalRuns = async context => (await readEvalInventory(context)).runs

export async function readOptionalEvalInventory(context) {
  try { return await readEvalInventory(context) } catch (error) {
    return { state: 'error', runs: [], diagnostics: [{ run_id: null, code: 'EVAL_ROOT_UNREADABLE', message: error.message }] }
  }
}

const assertRunId = runId => {
  if (!RUN_ID.test(runId)) throw new Error(`Unknown evaluation run "${runId}"`)
  return runId
}

export async function readEvalRun(context) {
  const runId = assertRunId(context.runId)
  const run = (await listEvalRuns(context)).find(item => item.run_id === runId)
  if (!run) throw new Error(`Unknown evaluation run "${runId}"`)
  const result = JSON.parse(await readFile(join(rootFrom(context), runId, 'result.json'), 'utf8'))
  return { ...run, result }
}

export async function readEvalCase(context) {
  const run = await readEvalRun(context)
  const suite = run.result.suites.find(item => item.cases?.some(testCase => testCase.case_id === context.caseId))
  const testCase = suite?.cases.find(item => item.case_id === context.caseId)
  if (!testCase) throw new Error(`Unknown evaluation case "${context.caseId}"`)
  return { run: { ...run, result: undefined }, suite: suite.suite, case: testCase }
}

export async function readEvalArtifact(context) {
  const run = await readEvalRun(context)
  const artifact = run.artifacts.find(item => item.kind === context.kind)
  if (!artifact) throw new Error(`Unknown evaluation artifact "${context.kind}"`)
  const path = join(rootFrom(context), run.run_id, artifact.name)
  if ((await stat(path)).size > 2 * 1024 * 1024) throw new Error('Evaluation artifact exceeds preview limit')
  const bytes = await readFile(path)
  if (bytes.length > 2 * 1024 * 1024) throw new Error('Evaluation artifact exceeds preview limit')
  return { ...artifact, run_id: run.run_id, bytes: bytes.length, digest: `sha256:${sha256(bytes)}`, content: bytes.toString('utf8') }
}
