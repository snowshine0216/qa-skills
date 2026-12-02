#!/usr/bin/env node
// build-inclusion CLI: prove a merged PR is in the build before verifying it.
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { parseArgs } from './lib/args.mjs'
import { runCheck } from './lib/check.mjs'
import { runUpgrade } from './lib/upgrade.mjs'
import { renderCheckText } from './lib/render.mjs'
import { runFind } from './lib/find/run.mjs'
import { renderFindText } from './lib/find/render.mjs'
import { writeInclusion } from './lib/io/output.mjs'
import { realCheckDeps, realFindDeps, realUpgradeDeps } from './lib/io/wiring.mjs'

export const USAGE = `Usage: bash skills/build-inclusion/scripts/run.sh <verb> [options]

  find    --pr <github-pr-url> [--pr ...] [--branch <branch>] [--json]
  check   --pr <github-pr-url> [--pr ...] [--key <ISSUE-KEY>]
          --env <SLOT> | --container <version>
          [--ios-app <path> | --ios-device <name|udid>] [--branch <branch>] [--json]
  upgrade --env <SLOT> --version <container-version|latest> [--branch <branch>] [--allow-upgrade]

  --branch defaults to the branch in the target's image tags (m2021-.-..., m2612-.-...),
  else m2021.

Exit: 0 decision made, 1 usage/config, 3 evidence read failed, 4 upgrade not allowed (plan printed).
`

async function find(opts, _context, io) {
  const { result, exitCode } = await runFind(opts, realFindDeps())
  io.out(opts.json ? `${JSON.stringify(result, null, 2)}\n` : `${renderFindText(result)}\n`)
  return exitCode
}

async function check(opts, { config, env }, io) {
  const mainRoot = resolveMainRepoRoot({ env })
  const { result, exitCode, error } = await runCheck(opts, realCheckDeps({ config, env, mainRoot }))
  if (error) {
    io.err(`build-inclusion: ${error}\n`)
    return exitCode
  }
  io.out(opts.json ? `${JSON.stringify(result, null, 2)}\n` : `${renderCheckText(result)}\n`)
  if (opts.key) io.err(`wrote ${writeInclusion(mainRoot, opts.key, result)}\n`)
  return exitCode
}

async function upgrade(opts, { config, env }, io) {
  const { exitCode, lines } = await runUpgrade(opts, realUpgradeDeps({ config, env }))
  const write = exitCode === 1 ? io.err : io.out
  write(`${lines.join('\n')}\n`)
  return exitCode
}

const VERBS = Object.freeze({ find, check, upgrade })

export async function main(argv, env, io) {
  const parsed = parseArgs(argv)
  if (parsed.verb === 'help' && !parsed.error) {
    io.out(USAGE)
    return 0
  }
  if (parsed.error) {
    io.err(`build-inclusion: ${parsed.error}\n\n${USAGE}`)
    return 1
  }
  const config = mergeConfig(env, loadDotenv())
  return VERBS[parsed.verb](parsed.opts, { config, env }, io)
}

if (isMainModule(import.meta.url)) {
  const io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }
  main(process.argv.slice(2), process.env, io)
    .then((code) => { process.exitCode = code })
    .catch((error) => {
      process.stderr.write(`build-inclusion: ${error.message ?? error}\n`)
      process.exitCode = 1
    })
}
