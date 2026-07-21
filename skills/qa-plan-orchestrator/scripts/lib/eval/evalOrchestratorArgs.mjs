// CLI argument parsing for the eval orchestrator (Batch 4 extraction from
// run-eval-orchestrator.mjs). Pure parsing — no I/O, no process.exit.
export const HELP_TEXT = `Usage: node skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs [options]

Options:
  --case <case-id>            Run a single canonical phase case
  --cases <path>              Load case definitions from a JSON file
  --out <dir>                 Output root (default: output/eval-harness/qa-plan-orchestrator)
  --run-id <id>               Reuse a specific orchestrator run id
  --help                      Show this help

Notes:
  - This command expects SPAWN_BRIDGE=orchestrator so the case fan-out goes through
    the spawn-manifest bridge.
  - SUBAGENT_RUNTIME=claude is authoritative; SUBAGENT_RUNTIME=copilot is smoke-only.
`

export function parseArgs(argv = process.argv.slice(2)) {
  const args = {}
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      args.help = true
      continue
    }
    if (arg === '--case') {
      args.case = argv[index + 1]
      index += 1
      continue
    }
    if (arg === '--cases') {
      args.cases = argv[index + 1]
      index += 1
      continue
    }
    if (arg === '--out') {
      args.out = argv[index + 1]
      index += 1
      continue
    }
    if (arg === '--run-id') {
      args.runId = argv[index + 1]
      index += 1
      continue
    }
    throw new Error(`Unknown option: ${arg}`)
  }
  return args
}

export function usesLegacyOnlyOptions(argv = []) {
  return argv.includes('--dry-run') || argv.includes('--allow-stale') || argv.includes('--validators-only') || argv.includes('--run-dir')
}
