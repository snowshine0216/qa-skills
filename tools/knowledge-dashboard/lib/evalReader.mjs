import { createHash } from 'node:crypto'
import { access, readdir, readFile, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'

const exists = path => access(path).then(() => true, () => false)
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const evalRoot = repoRoot => join(repoRoot, 'output', 'verification', 'confluence-corpus', 's6')

const artifactRows = async root => {
  const candidates = [
    ['json', 'result.json'], ['markdown', 'eval-report.md'], ['html', 'eval-report.html'], ['digest', 'result-digest.txt'],
  ]
  return (await Promise.all(candidates.map(async ([kind, name]) =>
    await exists(join(root, name)) ? { kind, name } : null))).filter(Boolean)
}

const summarize = async (root, result) => {
  const cases = result.suites.flatMap(suite => suite.cases ?? [])
  const modified = (await stat(join(root, 'result.json'))).mtime.toISOString()
  return {
    run_id: `s6/${basename(root)}`,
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
  }
}

export async function listEvalRuns({ repoRoot }) {
  const root = evalRoot(repoRoot)
  const entries = await readdir(root, { withFileTypes: true })
  const directories = entries.filter(entry => entry.isDirectory()).map(entry => join(root, entry.name))
  const rows = await Promise.all(directories.map(async directory => {
    const path = join(directory, 'result.json')
    return await exists(path) ? summarize(directory, await readJson(path)) : null
  }))
  return rows.filter(Boolean).sort((left, right) => right.modified_at.localeCompare(left.modified_at))
}

export async function readEvalRun({ repoRoot, runId }) {
  const run = (await listEvalRuns({ repoRoot })).find(item => item.run_id === runId)
  if (!run) throw new Error(`Unknown evaluation run "${runId}"`)
  const result = await readJson(join(evalRoot(repoRoot), runId.split('/').at(-1), 'result.json'))
  return { ...run, result }
}

export async function readEvalCase({ repoRoot, runId, caseId }) {
  const run = await readEvalRun({ repoRoot, runId })
  const suite = run.result.suites.find(item => item.cases?.some(testCase => testCase.case_id === caseId))
  const testCase = suite?.cases.find(item => item.case_id === caseId)
  if (!testCase) throw new Error(`Unknown evaluation case "${caseId}"`)
  return { run: { ...run, result: undefined }, suite: suite.suite, case: testCase }
}

export async function readEvalArtifact({ repoRoot, runId, kind }) {
  const run = await readEvalRun({ repoRoot, runId })
  const artifact = run.artifacts.find(item => item.kind === kind)
  if (!artifact) throw new Error(`Unknown evaluation artifact "${kind}"`)
  const path = join(evalRoot(repoRoot), runId.split('/').at(-1), artifact.name)
  const bytes = await readFile(path)
  if (bytes.length > 2 * 1024 * 1024) throw new Error('Evaluation artifact exceeds preview limit')
  return { ...artifact, run_id: runId, bytes: bytes.length, digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, content: bytes.toString('utf8') }
}
