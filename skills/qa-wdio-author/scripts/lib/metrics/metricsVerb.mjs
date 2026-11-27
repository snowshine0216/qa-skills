// `run.sh metrics <run-dir> [--dry-run]`: rewrites the run's wdio_author_run record on demand
// (SPEC-author-metrics "When"). <run-dir> must be <main-root>/output/qa-wdio-author/<FEATURE>/runs/<run-id>/.
// Exit 2 with one {"error"} line on stderr for bad arguments or a bad run folder. Otherwise always exit 0:
// {"written": "<path>"} (or {"dryRun": true, "record": ...}, writing nothing) on stdout, and one {"warning"}
// line on stderr when the record was not written. A metrics write never blocks a run.
import { realpathSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { projectsDirOf } from '../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { writeAuthorRunMetrics } from './writeIo.mjs'

const USAGE = 'usage: bash skills/qa-wdio-author/scripts/run.sh metrics <run-dir> [--dry-run]'

const refuse = (error) => ({ exitCode: 2, stdout: '', stderr: JSON.stringify({ error }) })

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

/** realRunDir, mainRoot → whether it is <mainRoot>/output/qa-wdio-author/<FEATURE>/runs/<run-id>. Pure. */
export const isAuthorRunDir = (realRunDir, mainRoot) => {
  const parts = relative(join(mainRoot, 'output', 'qa-wdio-author'), realRunDir).split(sep)
  return parts.length === 3 && parts[1] === 'runs' && parts.every((p) => p !== '' && p !== '..')
}

const locate = (runDir, env) => {
  const real = realDirOrNull(runDir)
  if (!real) return { error: `run folder is not a directory: ${runDir}` }
  try {
    const mainRoot = realpathSync(resolveMainRepoRoot({ env }))
    return isAuthorRunDir(real, mainRoot) ? { runDir: real }
      : { error: `run folder must be <main-root>/output/qa-wdio-author/<FEATURE>/runs/<run-id>/ (main root ${mainRoot})` }
  } catch (err) {
    return { error: err.message }
  }
}

const render = (result) => {
  if (result.warning) return { exitCode: 0, stdout: '', stderr: JSON.stringify({ warning: result.warning }) }
  const stderr = result.warnings.map((warning) => JSON.stringify({ warning })).join('\n')
  const stdout = result.dryRun ? JSON.stringify({ dryRun: true, record: result.record }) : JSON.stringify({ written: result.written })
  return { exitCode: 0, stdout, stderr }
}

/** argv (after `metrics`) → { exitCode, stdout, stderr }. */
export const metricsVerb = async ({ argv, env = process.env, now = () => new Date() }) => {
  const args = parse(argv)
  if (args.error) return refuse(args.error)
  const location = locate(args.runDir, env)
  if (location.error) return refuse(location.error)
  return render(await writeAuthorRunMetrics({ runDir: location.runDir, dryRun: args.dryRun, now: now(), projectsDir: projectsDirOf(env) }))
}
