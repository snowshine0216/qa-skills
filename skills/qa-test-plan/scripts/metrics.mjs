#!/usr/bin/env node
// CLI: node skills/qa-test-plan/scripts/metrics.mjs <feature-dir> [--round <n>] [--dry-run]
// Writes the feature folder's qa-task-metrics/v1 plan_round records to <feature-dir>/metrics/, one per
// closed owner-review round (SPEC-plan-run-metrics M2); --round <n> writes only round n. <feature-dir>
// must be <main-root>/output/qa-test-plan/<folder>/ (QA_SKILLS_MAIN_ROOT overrides the main root;
// symlinks are resolved). Exit 2 with one {"error"} line on stderr for bad arguments or a bad folder.
// Otherwise always exit 0: {"written": [...]} (or {"dryRun": true, "records": [...]}, writing nothing)
// on stdout, and one {"warning"} line on stderr per warning. A metrics write never blocks the plan.
// There is no --backfill: a round whose session transcripts are gone is filled later by the ledger
// backfill phase, not here. stage.mjs calls recordPlanMetrics after each owner-review close.
import { realpathSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { projectsDirOf } from '../../../lib/run-trace/usage/sessionFiles.mjs'
import { writePlanRoundMetrics } from './lib/metrics/writeIo.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_MD = join(SCRIPT_DIR, '..', 'SKILL.md')
const USAGE = 'usage: node skills/qa-test-plan/scripts/metrics.mjs <feature-dir> [--round <n>] [--dry-run]'
const OPTIONS = Object.freeze({ 'dry-run': { type: 'boolean' }, round: { type: 'string' } })

const refuse = (error) => ({ code: 2, stdout: '', stderr: JSON.stringify({ error }) })

const roundOf = (text) => (text === undefined ? undefined : /^[1-9]\d*$/.test(text) ? Number(text) : null)

const parse = (argv) => {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true })
    const round = roundOf(values.round)
    if (positionals.length !== 1 || round === null) return { error: USAGE }
    return { featureDir: positionals[0], round, dryRun: values['dry-run'] === true }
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

/** realFeatureDir, mainRoot → true when it is <mainRoot>/output/qa-test-plan/<folder>. Pure. */
export const isPlanFolder = (realFeatureDir, mainRoot) => {
  const parts = relative(join(mainRoot, 'output', 'qa-test-plan'), realFeatureDir).split(sep)
  return parts.length === 1 && parts[0] !== '' && parts[0] !== '..'
}

const locate = (featureDir, env) => {
  const real = realDirOrNull(featureDir)
  if (!real) return { error: `feature folder is not a directory: ${featureDir}` }
  try {
    const mainRoot = resolveMainRepoRoot({ env, cwd: SCRIPT_DIR })
    return isPlanFolder(real, mainRoot) ? { featureDir: real, mainRoot } : { error: `feature folder must be <main-root>/output/qa-test-plan/<folder>/ (main root ${mainRoot})` }
  } catch (err) {
    return { error: err.message }
  }
}

/** { featureDir, round?, dryRun?, env, now: Date } → { error } | writePlanRoundMetrics result. Never throws. */
export const recordPlanMetrics = ({ featureDir, round, dryRun = false, env = process.env, now = new Date() }) => {
  const location = locate(featureDir, env)
  if (location.error) return location
  return writePlanRoundMetrics({ ...location, round, dryRun, now, projectsDir: projectsDirOf(env), skillMdPath: SKILL_MD })
}

const render = (result) => {
  const stderr = result.warnings.map((warning) => JSON.stringify({ warning })).join('\n')
  const stdout = result.dryRun ? JSON.stringify({ dryRun: true, records: result.records }) : JSON.stringify({ written: result.written })
  return { code: 0, stdout, stderr }
}

export const main = (argv, { env = process.env, now = () => new Date() } = {}) => {
  const args = parse(argv)
  if (args.error) return refuse(args.error)
  const result = recordPlanMetrics({ ...args, env, now: now() })
  return result.error ? refuse(result.error) : render(result)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = main(process.argv.slice(2))
  if (result.stdout) process.stdout.write(`${result.stdout}\n`)
  if (result.stderr) process.stderr.write(`${result.stderr}\n`)
  process.exitCode = result.code
}
