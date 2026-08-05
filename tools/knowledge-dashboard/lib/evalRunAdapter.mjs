import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'

export const EVALUATION_SUITES = Object.freeze(['phase0', 'phase45', 'retrieval-all'])
const MAX_LOG_BYTES = 256 * 1024
const inside = (root, candidate) => {
  const offset = relative(resolve(root), resolve(candidate))
  return offset && !offset.startsWith('..') && !isAbsolute(offset)
}
const boundedCollector = () => {
  let value = Buffer.alloc(0)
  let truncated = false
  const append = chunk => {
    const remaining = Math.max(0, MAX_LOG_BYTES - value.length)
    if (chunk.length > remaining) truncated = true
    if (remaining) value = Buffer.concat([value, chunk.subarray(0, remaining)])
  }
  return { append, text: () => value.toString('utf8'), truncated: () => truncated }
}
const runChild = ({ executable, args, cwd, env }) => new Promise((resolveRun, reject) => {
  const child = spawn(executable, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
  const stdout = boundedCollector()
  const stderr = boundedCollector()
  child.stdout.on('data', stdout.append)
  child.stderr.on('data', stderr.append)
  child.on('error', reject)
  child.on('close', code => code === 0
    ? resolveRun({ stdout: stdout.text(), stderr: stderr.text(), truncated: stdout.truncated() || stderr.truncated() })
    : reject(new Error(`Evaluation exited ${code}: ${stderr.text().slice(-2_000)}`)))
})
const readSummary = async runDir => {
  try {
    const [result, digest] = await Promise.all([
      readFile(join(runDir, 'result.json'), 'utf8').then(JSON.parse),
      readFile(join(runDir, 'result-digest.txt'), 'utf8'),
    ])
    return {
      result_digest: `sha256:${digest.trim().replace(/^sha256:/, '')}`,
      case_count: result.suites.flatMap(suite => suite.cases ?? []).length,
      mutation_count: result.mutations.length, network_attempts: result.network_attempts.length,
    }
  } catch (error) { if (error.code === 'ENOENT') return {}; throw error }
}

export const createCliEvaluationAdapter = ({ codeRoot, evaluationRoot, runnerPath = join(codeRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'scripts', 'run-suite.mjs') }) => async ({ suite, runDir, update }) => {
  if (!EVALUATION_SUITES.includes(suite)) throw new Error('Unsupported evaluation suite')
  if (!inside(evaluationRoot, runDir)) throw new Error('Evaluation output must be confined to the evaluation root')
  await update({ phase: 'prepare', percent: 5, completed: 0, total: 1 })
  await update({ phase: 'suite', percent: 25, completed: 0, total: 1 })
  const logs = await runChild({
    executable: process.execPath, args: [runnerPath, '--suite', suite, '--offline', '--output', runDir], cwd: codeRoot,
    env: { PATH: process.env.PATH ?? '', KNOWLEDGE_EVAL_OFFLINE: '1', NO_COLOR: '1' },
  })
  await update({ phase: 'artifacts', percent: 90, completed: 1, total: 1 })
  return { status: 'completed', logs, ...await readSummary(runDir) }
}

export const createFixtureEvaluationAdapter = ({ delay = 40 } = {}) => async ({ suite, runDir, update }) => {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const pause = () => new Promise(resolvePause => setTimeout(resolvePause, delay))
  for (const patch of [{ phase: 'prepare', percent: 10 }, { phase: 'suite', percent: 55 }, { phase: 'artifacts', percent: 90 }]) { await pause(); await update(patch) }
  const selectedSuites = suite === 'retrieval-all' ? ['phase0', 'phase45'] : [suite]
  const suites = selectedSuites.map(selectedSuite => ({
    suite: selectedSuite, summary: { failed: 0 },
    cases: [{ case_id: `${selectedSuite}-fixture`, passed: true, metrics: { recall: 1 } }],
  }))
  const result = { schema_version: 1, suite, offline: true, passed: true, suites, mutations: [], network_attempts: [] }
  const bytes = `${JSON.stringify(result, null, 2)}\n`
  const { createHash } = await import('node:crypto')
  const digest = createHash('sha256').update(bytes).digest('hex')
  await mkdir(runDir, { recursive: true })
  await Promise.all([
    writeFile(join(runDir, 'result.json'), bytes), writeFile(join(runDir, 'result-digest.txt'), `${digest}\n`),
    writeFile(join(runDir, 'eval-report.md'), `# ${suite}\n`), writeFile(join(runDir, 'eval-report.html'), `<h1>${suite}</h1>\n`),
  ])
  return { status: 'completed', result_digest: `sha256:${digest}`, case_count: suites.length, mutation_count: 0, network_attempts: 0, logs: { stdout: '', stderr: '', truncated: false } }
}
