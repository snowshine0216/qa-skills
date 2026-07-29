#!/usr/bin/env node
// The `run-trace` CLI — the cross-run index and the one deletion path.
//
// `index` enumerates run DIRECTORIES across every skill and feature, joins each
// to its durable record, and applies the eligibility floor. Its output holds one
// line per run whatever that run's provenance, because listing and aggregating
// are different acts: an excluded run is shown carrying its verdict, never
// dropped. The header states the floor that was applied and the population it
// admitted, so `population 2/4` is on screen next to the runs it left out.
//
// `prune` is the only thing in this tool that deletes, and plan decision 10 is
// what shapes it: "never auto-delete", enforced by there being NO REAPER — no
// timer, no threshold, no background sweep. It refuses the latest run and any
// unfinalized run, it is a DRY RUN unless `--yes` is passed, and it removes the
// run directory only. The durable record survives, so a pruned run keeps its
// numbers in the workbook.
//
// Contract:
//   exit 0  the verb did what it said
//   exit 2  usage error (including an unparsable floor)
//   exit 3  nothing found to act on
//   exit 4  prune refused — a protected run, or one that is not there
import { rmSync } from 'node:fs'
import { ELIGIBILITY } from '../eligibility.mjs'
import { buildCrossRunIndex } from '../crossRunIndex.mjs'
import { collectIndexRows } from '../indexIo.mjs'
import { planPrune } from '../prune.mjs'
import { resolveMainRepoRoot } from '../paths.mjs'
import { readLatestPointer, listFeatureRuns } from '../runRegistry.mjs'
import { isMainModule } from '../../isMainModule.mjs'

const VERBS = ['index', 'prune']

const USAGE = `Usage: runTrace.mjs <verb> [options]

Verbs:
  index    List every run across every feature, with the eligibility floor applied
  prune    Remove ONE run directory (refuses the latest run and any unfinalized run)

Common:
  --main-root <dir>   Override the resolved main repo root

index:
  --skill <name>      Only this skill (default: every skill with a runs/ layout)
  --feature <KEY>     Only this feature
  --floor <version>   Eligibility floor, full dotted tuple (default: RUN_TRACE_VERSION_FLOOR, else none)
  --now <iso>         Pin the run-status staleness "now" (reproducible output)
  --json              Emit the whole index as JSON instead of the table

prune:
  --skill <name>      Required
  --feature <KEY>     Required
  --run-id <id>       Required
  --yes               Actually remove it. Without this the verb is a dry run.
`

export function parseArgs(argv = []) {
  const [verb, ...rest] = argv
  if (!verb) return { error: 'a verb is required' }
  if (!VERBS.includes(verb)) return { error: `Unknown verb: ${verb}` }

  const options = {
    verb, mainRoot: '', skill: '', feature: '', floor: '', now: '', runId: '', json: false, yes: false,
  }
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]
    if (arg === '--main-root') options.mainRoot = rest[++index] || ''
    else if (arg === '--skill') options.skill = rest[++index] || ''
    else if (arg === '--feature') options.feature = rest[++index] || ''
    else if (arg === '--floor') options.floor = rest[++index] || ''
    else if (arg === '--now') options.now = rest[++index] || ''
    else if (arg === '--run-id') options.runId = rest[++index] || ''
    else if (arg === '--json') options.json = true
    else if (arg === '--yes') options.yes = true
    else return { error: `Unknown option: ${arg}` }
  }
  return options
}

// The floor is CONFIGURABLE, and every configured value is printed back on the
// header line. A floor read from the environment and never shown would silently
// change every population count between two operators' terminals.
function resolveFloor(options, env) {
  return options.floor || env.RUN_TRACE_VERSION_FLOOR || ''
}

const EXCLUSION_LABEL = {
  [ELIGIBILITY.BELOW_FLOOR]: 'below_floor',
  [ELIGIBILITY.UNSTAMPED]: 'unstamped',
  [ELIGIBILITY.UNPARSABLE]: 'unparsable_version',
}

// `-` is the admitted marker and the verdict name is the excluded one, so the
// column reads as a reason rather than as a flag someone has to decode.
function runLine(row) {
  const admission = row.metrics_admitted ? '-' : (EXCLUSION_LABEL[row.eligibility.verdict] ?? 'not_indexed')
  const gate = row.indexed ? `${row.gate_verdict ?? '?'} ${row.gate_violations ?? 0}v` : 'not_indexed'
  return `  ${row.run_id}  ${row.status.padEnd(11)} ${gate.padEnd(14)} ${(row.version ?? 'unstamped').padEnd(11)} ${admission}`
}

function renderIndex(index) {
  const excluded = Object.entries(index.totals.excluded_by_verdict)
    .map(([verdict, count]) => `${count} ${verdict}`)
    .sort()
  const header = `floor ${index.floor ?? '(none)'}  ${index.totals.runs} run(s) in ${index.totals.features} feature(s)  `
    + `population ${index.totals.metrics_population}/${index.totals.runs}`
    + (excluded.length > 0 ? `  excluded: ${excluded.join(', ')}` : '')

  return [
    header,
    ...index.features.flatMap((feature) => [
      `${feature.skill}/${feature.feature}  ${feature.run_count} run(s)  population ${feature.metrics_population}/${feature.run_count}`,
      ...feature.runs.map(runLine),
    ]),
  ]
}

function indexVerb(options, io, env) {
  const mainRoot = options.mainRoot || resolveMainRepoRoot()
  const rows = collectIndexRows({
    mainRoot,
    skill: options.skill || null,
    feature: options.feature || null,
    now: options.now || null,
  })

  if (rows.length === 0) {
    io.error(`NO_RUNS_FOUND: no run directory under ${mainRoot}/output/*/*/runs/ matched.`)
    return 3
  }

  let index
  try {
    index = buildCrossRunIndex(rows, { floor: resolveFloor(options, env) || null })
  } catch (error) {
    io.error(`${error.message}\n\n${USAGE}`)
    return 2
  }

  if (options.json) {
    io.log(JSON.stringify(index, null, 2))
    return 0
  }

  for (const line of renderIndex(index)) io.log(line)
  return 0
}

function pruneVerb(options, io) {
  if (!options.skill || !options.feature || !options.runId) {
    io.error(`prune requires --skill, --feature and --run-id\n\n${USAGE}`)
    return 2
  }

  const mainRoot = options.mainRoot || resolveMainRepoRoot()
  const target = { mainRoot, skill: options.skill, feature: options.feature }
  const decision = planPrune({
    runs: listFeatureRuns(target),
    latestRunId: readLatestPointer(target),
    runId: options.runId,
  })

  if (!decision.allowed) {
    io.error(`REFUSED: ${decision.refusal}  ${decision.reason}`)
    return 4
  }

  if (!options.yes) {
    io.log(`DRY RUN: would remove ${decision.runDir}. Re-run with --yes to remove it. `
      + 'The durable record under <main-root>/runs/ is left in place either way.')
    return 0
  }

  // The run DIRECTORY only. The durable record is the recomputable half's
  // permanent home (plan decision 4) and outliving `output/` is its whole job.
  rmSync(decision.runDir, { recursive: true, force: true })
  io.log(`PRUNED: ${decision.runDir}`)
  return 0
}

export function runTraceCli(argv = process.argv.slice(2), io = console, env = process.env) {
  const options = parseArgs(argv)
  if (options.error) {
    io.error(`${options.error}\n\n${USAGE}`)
    return 2
  }
  return options.verb === 'index' ? indexVerb(options, io, env) : pruneVerb(options, io)
}

if (isMainModule(import.meta.url)) {
  process.exit(runTraceCli())
}
