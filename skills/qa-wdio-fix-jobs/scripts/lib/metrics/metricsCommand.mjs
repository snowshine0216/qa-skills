#!/usr/bin/env node
// `run.sh metrics --run-dir <dir> [--dry-run] [--quiet]`: writes a direct run's qa-task-metrics/v1 wdio_fix_run
// records, one per round, to <run-dir>/metrics/ (SPEC-fixjobs-metrics). SKILL.md runs it just before
// "Telemetry (run last)"; record-pr runs it with --quiet after recording the PR.
// The run dir must really be (after realpath) under the primary checkout's output/qa-wdio-fix-jobs/ or an
// automation-review handoff/fix/<slug>/ folder (record-pr's rule); a --case folder is skipped, untouched.
// Before writing it stamps this session's end (lib/run-receipt/stamp.mjs), so the agent's work after the last
// stamped verb is inside the session window; --dry-run stamps nothing and writes nothing.
// Exit 2 with one {"error"} line on stderr for bad arguments or a bad run dir. Otherwise always exit 0:
// {"written": [...]} / {"dryRun": true, "records": [...]} / {"skipped": "..."} on stdout, one {"warning"} line per
// problem on stderr. --quiet prints nothing on stdout and at most one joined {"warning"} line on stderr.
import { realpathSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { main as stampMain } from '../../../../../lib/run-receipt/stamp.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { projectsDirOf } from '../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { runDirPlaceError } from '../pr/recordPrCommand.mjs'
import { SKILL } from './record.mjs'
import { isCaseRunDir, writeWdioFixMetrics } from './writeIo.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_MD = join(HERE, '..', '..', '..', 'SKILL.md')
const USAGE = 'usage: run.sh metrics --run-dir <run-dir> [--dry-run]'
const OPTIONS = Object.freeze({ 'run-dir': { type: 'string' }, 'dry-run': { type: 'boolean' }, quiet: { type: 'boolean' } })

const refuse = (error) => ({ code: 2, stdout: '', stderr: JSON.stringify({ error }) })

const parse = (argv) => {
  try {
    const { values } = parseArgs({ args: argv, options: OPTIONS, strict: true })
    if (!values['run-dir']) return { error: `--run-dir is required; ${USAGE}` }
    return { runDir: values['run-dir'], dryRun: values['dry-run'] === true, quiet: values.quiet === true }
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

const locate = (runDir, env) => {
  const real = realDirOrNull(runDir)
  if (!real) return { error: `run dir not found: ${runDir}` }
  try {
    const placeError = runDirPlaceError(real, realpathSync(resolveMainRepoRoot({ env, cwd: HERE })))
    return placeError ? { error: placeError } : { runDir: real }
  } catch (err) {
    return { error: err.message }
  }
}

const warningLines = (warnings) => warnings.map((warning) => JSON.stringify({ warning })).join('\n')

const quietRender = (result) => {
  const warnings = result.warnings ?? []
  return { code: 0, stdout: '', stderr: warnings.length ? JSON.stringify({ warning: `metrics: ${warnings.join('; ')}` }) : '' }
}

const render = (result, quiet) => {
  if (quiet) return quietRender(result)
  if (result.skipped) return { code: 0, stdout: JSON.stringify({ skipped: result.skipped }), stderr: '' }
  const stdout = result.dryRun ? JSON.stringify({ dryRun: true, records: result.records }) : JSON.stringify({ written: result.written })
  return { code: 0, stdout, stderr: warningLines(result.warnings) }
}

// Best effort: a failed stamp never blocks the write.
const stampEnd = (runDir, env, now) => {
  try {
    stampMain(['--skill', SKILL, '--run-dir', runDir, '--phase', 'end'], { env, now: now.toISOString() })
  } catch {
    // the stamp is evidence of the session window, never a precondition
  }
}

export const main = (argv, { env = process.env, now = () => new Date() } = {}) => {
  const args = parse(argv)
  if (args.error) return refuse(args.error)
  const location = locate(args.runDir, env)
  if (location.error) return refuse(location.error)
  const at = now()
  if (!args.dryRun && !isCaseRunDir(location.runDir)) stampEnd(location.runDir, env, at)
  const result = writeWdioFixMetrics({ runDir: location.runDir, dryRun: args.dryRun, now: at, projectsDir: projectsDirOf(env), skillMdPath: SKILL_MD })
  return render(result, args.quiet)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = main(process.argv.slice(2))
  if (result.stdout) process.stdout.write(`${result.stdout}\n`)
  if (result.stderr) process.stderr.write(`${result.stderr}\n`)
  process.exitCode = result.code
}
