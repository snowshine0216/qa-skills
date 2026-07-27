#!/usr/bin/env node
// Bash-facing entry point for run-dir resolution. run.sh calls this once, at
// the top of a run, and uses the printed path for every phase.
//
// Contract:
//   stdout  the absolute run directory, and nothing else (it is captured by $(...))
//   exit 0  resolved (minted, reused, or an explicit override)
//   exit 3  REFUSED — the reason and the exact resume command are on stderr
//   exit 2  usage error
//
// Exit 3 is distinct from 1 so run.sh can tell a refusal from a crash.
import { resolveRunDir, resolveLatestRunDir, RunResolutionError } from '../resolveRunDir.mjs'
import { isMainModule } from '../../isMainModule.mjs'

const USAGE = `Usage: resolveRunDir.mjs --skill <skill> --feature <KEY> [options]

  --resume              Resume the unique unfinalized run; refuse on zero or ambiguity
  --run-id <id>         Resume a named run (disambiguates two unfinalized runs)
  --policy <p>          strict (default) | attach
  --latest              READ path: print the latest finalized run dir, never mint
  --override-env <VAR>  Env var naming an explicit run dir (e.g. FQPO_RUN_DIR)
`

export function parseArgs(argv) {
  const options = { skill: '', feature: '', resume: false, runId: '', policy: 'strict', latest: false, overrideEnvVar: '' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--resume') options.resume = true
    else if (arg === '--latest') options.latest = true
    else if (arg === '--skill') options.skill = argv[++index] || ''
    else if (arg === '--feature') options.feature = argv[++index] || ''
    else if (arg === '--run-id') options.runId = argv[++index] || ''
    else if (arg === '--policy') options.policy = argv[++index] || 'strict'
    else if (arg === '--override-env') options.overrideEnvVar = argv[++index] || ''
    else return { error: `Unknown option: ${arg}` }
  }
  if (!options.skill || !options.feature) return { error: '--skill and --feature are required' }
  return options
}

export function runResolveRunDirCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  if (options.error) {
    io.error(`${options.error}\n\n${USAGE}`)
    return 2
  }

  if (options.latest) {
    const runDir = resolveLatestRunDir({ skill: options.skill, feature: options.feature })
    if (!runDir) {
      io.error(`NO_RUN_FOUND: ${options.skill}/${options.feature} has no run on disk.`)
      return 3
    }
    io.log(runDir)
    return 0
  }

  try {
    const resolved = resolveRunDir({ ...options, overrideEnvVar: options.overrideEnvVar })
    io.log(resolved.runDir)
    return 0
  } catch (error) {
    if (error instanceof RunResolutionError) {
      io.error(error.message)
      return 3
    }
    io.error(String(error.message || error))
    return 1
  }
}

if (isMainModule(import.meta.url)) {
  process.exit(runResolveRunDirCli())
}
