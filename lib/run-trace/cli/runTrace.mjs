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
//   exit 0  the verb did what it said, and saw everything it tried to see
//   exit 2  usage error (an unparsable floor, an unsafe path segment, a flag
//           missing its value)
//   exit 3  nothing found to act on — and the walk was NOT blinded, which is why
//           this is distinct from 4
//   exit 4  refused, or reported blind: `prune` declined a protected run, or
//           `index` could not read a directory and said so. Both mean "the
//           answer you got is not the whole answer."
import { rmSync } from 'node:fs'
import { ELIGIBILITY, classifyEligibility } from '../eligibility.mjs'
import { buildCrossRunIndex } from '../crossRunIndex.mjs'
import { collectIndexRows } from '../indexIo.mjs'
import { planPrune } from '../prune.mjs'
import { isSafeSegment } from '../layout.mjs'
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
  const VALUE_FLAGS = {
    '--main-root': 'mainRoot', '--skill': 'skill', '--feature': 'feature',
    '--floor': 'floor', '--now': 'now', '--run-id': 'runId',
  }

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]
    if (arg === '--json') { options.json = true; continue }
    if (arg === '--yes') { options.yes = true; continue }

    const key = VALUE_FLAGS[arg]
    if (!key) return { error: `Unknown option: ${arg}` }

    // A value-taking flag must not eat the NEXT flag. `--skill --json` used to
    // yield `skill: '--json'`, which then walked a directory named `--json` and
    // reported an empty index — a typo turned into a clean board.
    const value = rest[++index]
    if (value === undefined || value.startsWith('--')) {
      return { error: `${arg} needs a value (got ${value === undefined ? 'end of arguments' : value})` }
    }
    options[key] = value
  }
  return options
}

// The floor is CONFIGURABLE, and every configured value is printed back on the
// header line. A floor read from the environment and never shown would silently
// change every population count between two operators' terminals.
function resolveFloor(options, env) {
  return options.floor || env.RUN_TRACE_VERSION_FLOOR || ''
}

// Checked at the edge, so `--skill ../../etc` is a usage error carrying the
// usage text rather than an empty index or a stack trace from inside layout.mjs.
function unsafeSegments(options) {
  return [['--skill', options.skill], ['--feature', options.feature], ['--run-id', options.runId]]
    .filter(([, value]) => value && !isSafeSegment(value))
    .map(([flag, value]) => `INVALID_LAYOUT_SEGMENT: ${flag} ${JSON.stringify(value)} is not a safe directory name`)
}

// `-` is the admitted marker and the verdict name is the excluded one, so the
// column reads as a reason rather than as a flag someone has to decode.
//
// A run excluded ONLY because nothing has reduced it yet reports `not_indexed`
// followed by the reason. The reason used to be computed, threaded all the way
// through the index, and then dropped at the display layer — visible only under
// `--json`, which is exactly where an operator scanning a table will not look.
function runLine(row) {
  const excluded = row.eligibility.verdict !== ELIGIBILITY.ELIGIBLE
  const admission = excluded
    ? row.eligibility.verdict
    : (row.indexed ? '-' : `not_indexed (${row.index_reason ?? 'reason not recorded'})`)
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
  const floor = resolveFloor(options, env) || null

  // The floor is validated FIRST, before anything touches the disk. Validating
  // it after the empty-tree check meant a typo'd `--floor` on an empty tree
  // reported "nothing found" — blaming the data for a mistake in the arguments.
  try {
    classifyEligibility({ version: '0.0.0', floor })
  } catch (error) {
    io.error(`${error.message}\n\n${USAGE}`)
    return 2
  }

  let rows
  let walkErrors
  try {
    ({ rows, walkErrors } = collectIndexRows({
      mainRoot,
      skill: options.skill || null,
      feature: options.feature || null,
      // The CLI is the I/O EDGE and supplies the real clock. Forwarding null
      // made classifyRunStatus return `abandoned` for EVERY unfinalized run on
      // the default invocation — filing live runs in the dead bucket the tool
      // exists to surface. `--now` still overrides, so reports stay reproducible.
      now: options.now || new Date().toISOString(),
    }))
  } catch (error) {
    // An unsafe --skill / --feature is rejected by layout.mjs's assertSegment.
    // That is a usage error, and it should read as one rather than as a stack.
    io.error(`${error.message}\n\n${USAGE}`)
    return 2
  }

  // Printed BEFORE the empty check, and printed even on success. A directory the
  // walk could not read produces no rows, and no rows looks exactly like an
  // empty tree — so saying nothing here is the tool reporting a clean board
  // because it could not look.
  for (const error of walkErrors) io.error(`UNREADABLE: ${error} — runs under it are missing from this index`)

  if (rows.length === 0) {
    if (walkErrors.length > 0) return 4
    io.error(`NO_RUNS_FOUND: no run directory under ${mainRoot}/output/*/*/runs/ matched.`)
    return 3
  }

  const index = buildCrossRunIndex(rows, { floor })

  // ONE exit code for both renderings. The table path exiting 4 while --json
  // exited 0 on identical state would hand any CI consumer a clean board.
  const code = walkErrors.length > 0 ? 4 : 0

  if (options.json) {
    io.log(JSON.stringify({ ...index, walk_errors: walkErrors }, null, 2))
    return code
  }

  for (const line of renderIndex(index)) io.log(line)
  return code
}

function pruneVerb(options, io) {
  if (!options.skill || !options.feature || !options.runId) {
    io.error(`prune requires --skill, --feature and --run-id\n\n${USAGE}`)
    return 2
  }

  const mainRoot = options.mainRoot || resolveMainRepoRoot()
  const target = { mainRoot, skill: options.skill, feature: options.feature }

  let decision
  try {
    decision = planPrune({
      runs: listFeatureRuns(target),
      latestRunId: readLatestPointer(target),
      runId: options.runId,
    })
  } catch (error) {
    io.error(`${error.message}\n\n${USAGE}`)
    return 2
  }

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

  const unsafe = unsafeSegments(options)
  if (unsafe.length > 0) {
    io.error(`${unsafe.join('\n')}\n\n${USAGE}`)
    return 2
  }

  return options.verb === 'index' ? indexVerb(options, io, env) : pruneVerb(options, io)
}

if (isMainModule(import.meta.url)) {
  process.exit(runTraceCli())
}
