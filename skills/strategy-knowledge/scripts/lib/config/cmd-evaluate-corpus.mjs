import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'

const usage = () => console.log(`Usage: run.sh evaluate-corpus --offline [--suite all|phase0|phase45|golden] [--output <dir>]

Runs the Phase 0, Phase 4.5, and approved golden benchmark suites without network access.
Default suite: all
Default output: <main worktree>/output/knowledge-corpus/all
--output is relative to the authoritative main worktree output.`)

const args = process.argv.slice(3)
if (args.includes('--help') || args.includes('-h')) {
  usage()
  process.exit(0)
}
if (!args.includes('--offline')) {
  console.error('Error: --offline is required')
  process.exit(1)
}
const repoRoot = resolve(process.argv[2])
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const suite = args.includes('--suite') ? args[args.indexOf('--suite') + 1] : 'all'
const outputArg = args.includes('--output') ? args[args.indexOf('--output') + 1] : `knowledge-corpus/${suite}`
const output = resolveAuthoritativeOutputPath(mainRoot, outputArg.replace(/^output[\\/]/, ''))
const script = join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs')
const result = spawnSync(process.execPath, [script, '--suite', suite, '--offline', '--output', output], {
  cwd: repoRoot,
  encoding: 'utf8',
  stdio: 'inherit',
  env: { ...process.env, NO_NETWORK: '1' },
})
if (result.error) throw result.error
process.exit(result.status ?? 1)
