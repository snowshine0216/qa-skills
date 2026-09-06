import { isAbsolute, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig } from '../../../lib/jira/client.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { writeTestPlanningExport } from './lib/export/testPlanning.mjs'
import { runTrendsServe } from './lib/http/serve.mjs'
import { acceptOverlay } from './lib/overlay/accept.mjs'
import { draftOverlays, resumeDraftOverlays } from './lib/overlay/spawn.mjs'
import { loadRegistries, writeManagerProjection } from './lib/projection/write.mjs'
import { resolveTrendsOutputRoot } from './lib/runtime/outputRoot.mjs'
import { loadFixtureAdapter } from './lib/source/fixture.mjs'
import { loadSourceConfig } from './lib/source/jql.mjs'
import { refresh } from './lib/source/refresh.mjs'
import { createLiveAdapter } from './lib/source/search.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_CONFIG = join(SKILL_DIR, 'config', 'jira-source.json')

export function usage() {
  return [
    'Usage: customer-defect-trends <verb> [options]',
    '  refresh         snapshot Jira-as-is fields onto Trends records',
    '  project         rebuild projections/manager.json (Stage 2)',
    '  serve           manager page on :4320 (Stage 3)',
    '  draft-overlays  write SPAWN_MANIFEST for overlay drafts (orchestrator dispatch)',
    '  accept-overlay  persist overlay fields on a Trends record',
    '  export-test-planning  sanitized Trends projection (no names or ServiceNow ids)',
    '',
    'Options:',
    '  --output-dir DIR     inject output root (default <primary>/output/customer-defect-trends)',
    '  --jira-fixture PATH  synthetic Jira population; skip live Jira',
    '  --host HOST          bind host (default 0.0.0.0)',
    '  --port PORT          bind port (default 4320)',
    '  --resume             continue draft-overlays after orchestrator dispatch',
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
    else rest.push(token)
  }
  args.verb = rest[0] ?? null
  return args
}

const resolvePath = (value) => (value && !isAbsolute(value) ? resolve(value) : value)

async function dispatchRefresh(args, io) {
  const outputRoot = resolveTrendsOutputRoot({ outputDir: args.outputDir })
  const fixturePath = resolvePath(args.jiraFixture)
  const adapter = fixturePath ? loadFixtureAdapter(fixturePath) : createLiveAdapter()
  const jiraConfig = fixturePath ? {} : getJiraConfig()
  const result = await refresh({
    outputRoot,
    adapter,
    config: loadSourceConfig(SOURCE_CONFIG),
    jiraConfig,
  })
  io.stdout(`wrote ${result.written} record(s) to ${join(outputRoot, 'records')}\n`)
  return 0
}

async function dispatchProject(args, io) {
  const outputRoot = resolveTrendsOutputRoot({ outputDir: args.outputDir })
  const registries = await loadRegistries({ outputRoot, skillDir: SKILL_DIR })
  const result = await writeManagerProjection(outputRoot, { registries })
  io.stdout(`wrote ${result.path} (${result.projection.strip.population} records)\n`)
  return 0
}

async function dispatchServe(argv, io, runtime) {
  const result = await runTrendsServe({ args: argv, runtime })
  io.stdout(result.stdout)
  return result.exitCode
}

const overlayJiraFor = (args) => {
  const fixturePath = resolvePath(args.jiraFixture)
  if (fixturePath) return { adapter: loadFixtureAdapter(fixturePath), jiraConfig: {} }
  return { adapter: createLiveAdapter(), jiraConfig: getJiraConfig() }
}

async function dispatchDraftOverlays(args, io) {
  const outputRoot = resolveTrendsOutputRoot({ outputDir: args.outputDir })
  if (args.resume) {
    try {
      const result = await resumeDraftOverlays({ outputRoot })
      io.stdout(`wrote ${result.written.length} draft(s)\n`)
      return 0
    } catch (error) {
      io.stderr(`${error.message}\n`)
      return 1
    }
  }
  const { adapter, jiraConfig } = overlayJiraFor(args)
  const result = await draftOverlays({
    outputRoot,
    adapter,
    skillDir: SKILL_DIR,
    key: args.key,
    jiraConfig,
  })
  io.stdout(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
  return 0
}

async function dispatchAcceptOverlay(args, io) {
  if (!args.key || args.overlay == null) {
    io.stderr('accept-overlay requires --key and --overlay\n')
    return 2
  }
  const { adapter, jiraConfig } = overlayJiraFor(args)
  const record = await acceptOverlay({
    outputRoot: resolveTrendsOutputRoot({ outputDir: args.outputDir }),
    key: args.key,
    overlay: JSON.parse(args.overlay),
    skillDir: SKILL_DIR,
    jiraAdapter: adapter,
    jiraConfig,
  })
  io.stdout(`accepted overlay for ${record.key}\n`)
  return 0
}

async function dispatchExportTestPlanning(args, io) {
  const path = await writeTestPlanningExport(resolveTrendsOutputRoot({ outputDir: args.outputDir }))
  io.stdout(`wrote ${path}\n`)
  return 0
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
  if (args.verb === 'refresh') return dispatchRefresh(args, io)
  if (args.verb === 'project') return dispatchProject(args, io)
  if (args.verb === 'serve') return dispatchServe(argv, io, deps.runtime ?? {})
  if (args.verb === 'draft-overlays') return dispatchDraftOverlays(args, io)
  if (args.verb === 'accept-overlay') return dispatchAcceptOverlay(args, io)
  if (args.verb === 'export-test-planning') return dispatchExportTestPlanning(args, io)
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
