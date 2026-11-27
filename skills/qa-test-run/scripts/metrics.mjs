#!/usr/bin/env node
// CLI: node skills/qa-test-run/scripts/metrics.mjs <runDir> [--dry-run]
// Writes the run's qa-task-metrics/v1 test_run record to <runDir>/metrics/ at finish or pause
// (SPEC-plan-run-metrics M3). <runDir> must be <main-root>/output/qa-test-run/<KEY>/runs/<RUN_ID>/.
// Exit 2 with one {"error"} line on stderr for bad arguments or a bad run folder. Otherwise always
// exit 0: {"written": "<path>"} (or {"dryRun": true, "record": ...}, writing nothing) on stdout, and
// one {"warning"} line on stderr when the record was not written. A metrics write never blocks a run.
import { realpathSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { projectsDirOf } from '../../../lib/run-trace/usage/sessionFiles.mjs'
import { writeTestRunMetrics } from './lib/metrics/writeIo.mjs'

const SKILL_MD = join(dirname(fileURLToPath(import.meta.url)), '..', 'SKILL.md')
const USAGE = 'usage: node skills/qa-test-run/scripts/metrics.mjs <runDir> [--dry-run]'

const refuse = (error) => ({ code: 2, stdout: '', stderr: JSON.stringify({ error }) })

const parse = (argv) => {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: { 'dry-run': { type: 'boolean' } }, allowPositionals: true, strict: true })
    return positionals.length === 1 ? { runDir: positionals[0], dryRun: values['dry-run'] === true } : { error: USAGE }
  } catch (err) {
    return { error: `${err.message}; ${USAGE}` }
  }
}

const realDirOrNull = (path) => {
  try {
    return statSync(path).isDirectory() ? realpathSync(path) : null
  } catch {
    return null
  }
}

/** realRunDir, mainRoot → { jiraKey, runId } when it is <mainRoot>/output/qa-test-run/<KEY>/runs/<RUN_ID>, else null. Pure. */
export const runLocationOf = (realRunDir, mainRoot) => {
  const parts = relative(join(mainRoot, 'output', 'qa-test-run'), realRunDir).split(sep)
  if (parts.length !== 3 || parts[1] !== 'runs' || parts.some((p) => p === '' || p === '..')) return null
  return { jiraKey: parts[0], runId: parts[2] }
}

const locate = (runDir, env) => {
  const real = realDirOrNull(runDir)
  if (!real) return { error: `run folder is not a directory: ${runDir}` }
  try {
    const mainRoot = resolveMainRepoRoot({ env })
    const location = runLocationOf(real, mainRoot)
    return location ? { runDir: real, ...location } : { error: `run folder must be <main-root>/output/qa-test-run/<KEY>/runs/<RUN_ID>/ (main root ${mainRoot})` }
  } catch (err) {
    return { error: err.message }
  }
}

const render = (result) => {
  if (result.warning) return { code: 0, stdout: '', stderr: JSON.stringify({ warning: result.warning }) }
  const stderr = result.warnings.map((warning) => JSON.stringify({ warning })).join('\n')
  const stdout = result.dryRun ? JSON.stringify({ dryRun: true, record: result.record }) : JSON.stringify({ written: result.written })
  return { code: 0, stdout, stderr }
}

export const main = async (argv, { env = process.env, now = () => new Date() } = {}) => {
  const args = parse(argv)
  if (args.error) return refuse(args.error)
  const location = locate(args.runDir, env)
  if (location.error) return refuse(location.error)
  return render(await writeTestRunMetrics({
    ...location, dryRun: args.dryRun, now: now(), projectsDir: projectsDirOf(env), skillMdPath: SKILL_MD,
  }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await main(process.argv.slice(2))
  if (result.stdout) process.stdout.write(`${result.stdout}\n`)
  if (result.stderr) process.stderr.write(`${result.stderr}\n`)
  process.exitCode = result.code
}
