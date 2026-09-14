import { isMainModule } from '../../../lib/isMainModule.mjs'
import { isReleaseToken } from './lib/analytics/releaseJql.mjs'
import { dispatchCli } from './lib/runtime/cliDispatch.mjs'

export function usage() {
  return [
    'Usage: customer-defect-trends <verb> [options]',
    '  refresh         publish snapshots/<id>/ and atomic CURRENT.json after terminal assessments',
    '  project         rebuild projections/manager.json from the published snapshot; project --analytics-input PATH writes analytics onto the published snapshot then rebuilds manager.json and does not call Jira',
    '  ingest-cohort   fetch Jira Features for --release YY.MM onto the published snapshot; project stays Jira-free',
    '  serve           manager page on :4320 (Stage 3)',
    '  draft-overlays  write SPAWN_MANIFEST for overlay drafts (orchestrator dispatch)',
    '  accept-overlay  persist overlay fields on a Trends record',
    '  tag-introductions  write SPAWN_MANIFEST for C→Feature introduction drafts (orchestrator dispatch)',
    '  accept-introduction  stamp C→Feature introduction (or none)',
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
    '  --release YY.MM      Version-picker release for ingest-cohort, tag-introductions, accept-introduction',
    '  --jira-fixture PATH  synthetic Jira population; skip live Jira',
    '  --analytics-input PATH  findings/census JSON (or cqtCohort output) for snapshot metrics',
    '  --delivery-index-dir DIR  CQT index-YY.MM.json dir for Features released overlay (omit for 0)',
    '  --host HOST          bind host (default 0.0.0.0)',
    '  --port PORT          bind port (default 4320)',
    '  --resume             continue draft-overlays, tag-introductions, or a halted refresh',
    '  --key KEY            issue key (accept-overlay, accept-introduction; optional for draft-overlays)',
    '  --overlay JSON       partial overlay bundle for accept-overlay',
    '  --feature KEY        Feature key or none (accept-introduction)',
    '  --gist TEXT          introduction gist (accept-introduction)',
    '  --source-kind KIND   feature|defect|other (accept-introduction with --feature none)',
    '  --source-id ID       introducer id (accept-introduction with --feature none)',
    '  --source-release YY.MM  introducer release (accept-introduction with --feature none)',
    '  --regression-only    tag-introductions: only regression===true C',
  ].join('\n')
}

export function parseArgs(argv) {
  const args = {
    verb: null,
    outputDir: null,
    jiraFixture: null,
    analyticsInput: null,
    deliveryIndexDir: null,
    host: null,
    port: null,
    help: false,
    resume: false,
    key: null,
    overlay: null,
    baselineDir: null,
    from: null,
    to: null,
    release: null,
    feature: null,
    gist: null,
    sourceKind: null,
    sourceId: null,
    sourceRelease: null,
    regressionOnly: false,
  }
  const rest = []
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--help' || token === '-h') args.help = true
    else if (token === '--output-dir') args.outputDir = argv[++i]
    else if (token === '--jira-fixture') args.jiraFixture = argv[++i]
    else if (token === '--analytics-input') args.analyticsInput = argv[++i]
    else if (token === '--delivery-index-dir') args.deliveryIndexDir = argv[++i]
    else if (token === '--host') args.host = argv[++i]
    else if (token === '--port') args.port = argv[++i]
    else if (token === '--resume') args.resume = true
    else if (token === '--key') args.key = argv[++i]
    else if (token === '--overlay') args.overlay = argv[++i]
    else if (token === '--baseline-dir') args.baselineDir = argv[++i]
    else if (token === '--from') args.from = argv[++i]
    else if (token === '--to') args.to = argv[++i]
    else if (token === '--release') args.release = argv[++i]
    else if (token === '--feature') args.feature = argv[++i]
    else if (token === '--gist') args.gist = argv[++i]
    else if (token === '--source-kind') args.sourceKind = argv[++i]
    else if (token === '--source-id') args.sourceId = argv[++i]
    else if (token === '--source-release') args.sourceRelease = argv[++i]
    else if (token === '--regression-only') args.regressionOnly = true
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
  const needsRelease = ['ingest-cohort', 'tag-introductions', 'accept-introduction']
  if (needsRelease.includes(args.verb) && !isReleaseToken(args.release)) {
    io.stderr(`${usage()}\n`)
    return 2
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
