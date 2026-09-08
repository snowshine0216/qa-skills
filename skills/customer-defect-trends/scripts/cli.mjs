import { isMainModule } from '../../../lib/isMainModule.mjs'
import { dispatchCli } from './lib/runtime/cliDispatch.mjs'

export function usage() {
  return [
    'Usage: customer-defect-trends <verb> [options]',
    '  refresh         publish snapshots/<id>/ and atomic CURRENT.json after terminal assessments',
    '  project         rebuild projections/manager.json from the published snapshot',
    '  serve           manager page on :4320 (Stage 3)',
    '  draft-overlays  write SPAWN_MANIFEST for overlay drafts (orchestrator dispatch)',
    '  accept-overlay  persist overlay fields on a Trends record',
    '  export-test-planning  sanitized Trends projection (no names or ServiceNow ids)',
    '  shadow-migrate  compare a baseline snapshot tree to --output-dir without writing the baseline',
    '  cutover         point CURRENT.json at --to when that snapshot exists',
    '  rollback        restore CURRENT.json to --to and append a rollback event',
    '',
    'Options:',
    '  --output-dir DIR     inject output root (default <primary>/output/customer-defect-trends)',
    '  --baseline-dir DIR   previous snapshot tree (shadow-migrate)',
    '  --from ID            snapshot id before cutover',
    '  --to ID              snapshot id to point CURRENT at (cutover/rollback)',
    '  --jira-fixture PATH  synthetic Jira population; skip live Jira',
    '  --host HOST          bind host (default 0.0.0.0)',
    '  --port PORT          bind port (default 4320)',
    '  --resume             continue draft-overlays or a halted refresh',
    '  --key KEY            issue key (accept-overlay; optional for draft-overlays)',
    '  --overlay JSON       partial overlay bundle for accept-overlay',
  ].join('\n')
}

export function parseArgs(argv) {
  const args = {
    verb: null,
    outputDir: null,
    jiraFixture: null,
    host: null,
    port: null,
    help: false,
    resume: false,
    key: null,
    overlay: null,
    baselineDir: null,
    from: null,
    to: null,
  }
  const rest = []
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--help' || token === '-h') args.help = true
    else if (token === '--output-dir') args.outputDir = argv[++i]
    else if (token === '--jira-fixture') args.jiraFixture = argv[++i]
    else if (token === '--host') args.host = argv[++i]
    else if (token === '--port') args.port = argv[++i]
    else if (token === '--resume') args.resume = true
    else if (token === '--key') args.key = argv[++i]
    else if (token === '--overlay') args.overlay = argv[++i]
    else if (token === '--baseline-dir') args.baselineDir = argv[++i]
    else if (token === '--from') args.from = argv[++i]
    else if (token === '--to') args.to = argv[++i]
    else rest.push(token)
  }
  args.verb = rest[0] ?? null
  return args
}

export async function main(argv, deps = {}) {
  const io = {
    stdout: deps.stdout ?? ((text) => process.stdout.write(text)),
    stderr: deps.stderr ?? ((text) => process.stderr.write(text)),
  }
  const args = parseArgs(argv)
  if (args.help || !args.verb) {
    io.stdout(`${usage()}\n`)
    return 0
  }
  const code = await dispatchCli(args, io, argv, deps.runtime ?? {})
  if (code != null) return code
  io.stderr(`${usage()}\n`)
  return 2
}

if (isMainModule(import.meta.url)) {
  const argv = process.argv.slice(2)
  main(argv)
    .then((code) => {
      if (code !== 0) process.exit(code)
      const args = parseArgs(argv)
      if (args.help || args.verb !== 'serve') process.exit(code)
    })
    .catch((error) => {
      process.stderr.write(`${error.message}\n`)
      process.exit(1)
    })
}
