import { isMainModule } from '../../../lib/isMainModule.mjs'
import { isReleaseToken } from './lib/analytics/releaseJql.mjs'
import { dispatchCli } from './lib/runtime/cliDispatch.mjs'

const FLAG_TOKENS = new Map([
  ['--help', 'help'], ['-h', 'help'], ['--resume', 'resume'],
  ['--dry-run', 'publish'], ['--publish', 'publish'], ['--regression-only', 'regressionOnly'],
])
const VALUE_TOKENS = new Map([
  ['--output-dir', 'outputDir'], ['--jira-fixture', 'jiraFixture'], ['--analytics-input', 'analyticsInput'],
  ['--delivery-index-dir', 'deliveryIndexDir'], ['--host', 'host'], ['--port', 'port'], ['--key', 'key'],
  ['--keys', 'keys'], ['--budget-file', 'budgetFile'],
  ['--overlay', 'overlay'], ['--baseline-dir', 'baselineDir'], ['--from', 'from'], ['--to', 'to'],
  ['--release', 'release'], ['--version', 'version'], ['--feature', 'feature'], ['--gist', 'gist'], ['--source-kind', 'sourceKind'],
  ['--source-id', 'sourceId'], ['--source-release', 'sourceRelease'],
])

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
    '  migrate-release explicitly validate or publish one captured release inventory (default dry-run)',
    '  shadow-migrate  compare a baseline snapshot tree to --output-dir without writing the baseline',
    '  cutover         point CURRENT.json at --to when that snapshot exists',
    '  rollback        restore CURRENT.json to --to and append a rollback event',
    '  release-bundle-rollback  restore cohorts/<release>/bundles/current.json to --version without rewriting CURRENT.json',
    '  acquire-case-evidence  bounded complaint/source capture (--dry-run or --publish)',
    '',
    'Options:',
    '  --output-dir DIR     inject output root (default <primary>/output/customer-defect-trends)',
    '  --baseline-dir DIR   previous snapshot tree (shadow-migrate)',
    '  --from ID            snapshot id before cutover',
    '  --to ID              snapshot id to point CURRENT at (cutover/rollback)',
    '  --release YY.MM      Version-picker release for ingest-cohort, tag-introductions, accept-introduction, release-bundle-rollback',
    '  --version ID         reviewed release-bundle version (release-bundle-rollback)',
    '  --dry-run             validate migrate-release or emit acquisition manifest without providers',
    '  --publish             publish a validated migrate-release candidate or case packets',
    '  --keys KEYS           comma-separated case keys (acquire-case-evidence)',
    '  --budget-file PATH    versioned acquisition budget JSON (acquire-case-evidence)',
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

export function parseArgumentToken(token) {
  if (FLAG_TOKENS.has(token)) return { kind: 'flag', name: FLAG_TOKENS.get(token), consumesValue: false }
  if (VALUE_TOKENS.has(token)) return { kind: 'value', name: VALUE_TOKENS.get(token), consumesValue: true }
  return { kind: 'rest', name: null, consumesValue: false }
}

export function applyArgument({ args, rest }, token, argv, index) {
  const parsed = parseArgumentToken(token)
  if (parsed.kind === 'flag') {
    return { args: { ...args, [parsed.name]: token !== '--dry-run' }, rest, nextIndex: index + 1 }
  }
  if (parsed.kind === 'value') {
    return { args: { ...args, [parsed.name]: argv[index + 1] }, rest, nextIndex: index + 2 }
  }
  return { args, rest: [...rest, token], nextIndex: index + 1 }
}

function defaultParseArgs() {
  return {
    verb: null, outputDir: null, jiraFixture: null, analyticsInput: null, deliveryIndexDir: null,
    host: null, port: null, help: false, resume: false, key: null, overlay: null, baselineDir: null,
    from: null, to: null, release: null, feature: null, gist: null, sourceKind: null, sourceId: null,
    sourceRelease: null, regressionOnly: false,
  }
}

export function parseArgs(argv) {
  const folded = argv.reduce((state, token, index) => (
    index === state.nextIndex
      ? applyArgument({ args: state.args, rest: state.rest }, token, argv, index)
      : state
  ), { args: defaultParseArgs(), rest: [], nextIndex: 0 })
  return { ...folded.args, verb: folded.rest[0] ?? null }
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
  if ((args.verb === 'migrate-release' || args.verb === 'acquire-case-evidence')
    && argv.includes('--dry-run') && argv.includes('--publish')) {
    io.stderr(`${args.verb} accepts only one of --dry-run or --publish\n`)
    return 2
  }
  const needsRelease = [
    'ingest-cohort', 'tag-introductions', 'accept-introduction', 'migrate-release', 'release-bundle-rollback',
  ]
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
