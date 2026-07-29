#!/usr/bin/env node
// One-time migration of flat run directories into <feature>/runs/<run-id>/.
//
// DRY RUN BY DEFAULT — `--apply` is required to touch anything. The report
// names the same-key/same-timestamp snapshot groups explicitly, because merging
// them silently would destroy a snapshot and splitting them into two runs would
// invent history that never happened.
import { resolveMainRepoRoot } from '../paths.mjs'
import { outputRootFor } from '../layout.mjs'
import { scanOutputRoot, applyMigration } from '../migrate.mjs'
import { planMigration } from '../migrationPlan.mjs'
import { isMainModule } from '../../isMainModule.mjs'

const DEFAULT_SKILL = 'qa-plan-orchestrator'

export function parseArgs(argv) {
  const options = { skill: DEFAULT_SKILL, apply: false }
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--apply') options.apply = true
    else if (argv[index] === '--skill') options.skill = argv[++index] || DEFAULT_SKILL
    else return { error: `Unknown option: ${argv[index]}` }
  }
  return options
}

// The note has to name the field that was ACTUALLY missing. Every one of
// qa-browser-test's directories takes the directory-name fallback, but its
// run.json is present and healthy — what it lacks is a run_key, because its
// run_id is the Jira key. A blanket "no run.json" sends the reader to the wrong
// file and makes a one-line fix look like a corrupt run tree.
const ID_REASON_NOTES = Object.freeze({
  no_run_json: 'no run.json',
  unreadable_run_json: 'run.json is present but could not be read',
  no_run_key: 'run.json carries no run_key',
  no_started_at: 'run.json carries no started_at',
  unformattable_started_at: 'run.json started_at is not a usable timestamp',
})

/** Pure: the trailing `[…]` note for one move, or '' when the id was derived. */
export function formatIdSourceNote(move) {
  if (move?.idSource !== 'directory_name') return ''
  const reason = ID_REASON_NOTES[move.idReason] ?? `unrecognized reason: ${move.idReason}`
  return `  [id from directory name — ${reason}]`
}

function renderMoves(report, io) {
  const moves = report.dryRun ? report.wouldMove : report.moved
  io.log(`\n${report.dryRun ? 'WOULD MOVE' : 'MOVED'} (${moves.length}):`)
  for (const move of moves) {
    io.log(`  ${move.from}  ->  ${move.to}${formatIdSourceNote(move)}`)
  }
}

function renderSnapshotGroups(report, io) {
  if (report.snapshotGroups.length === 0) return
  io.log(`\nSNAPSHOT GROUPS (${report.snapshotGroups.length}) — ONE run each, snapshotted twice:`)
  for (const group of report.snapshotGroups) {
    io.log(`  ${group.feature}  run ${group.runId}`)
    io.log(`    run_key    ${group.runKey}`)
    io.log(`    started_at ${group.startedAt}`)
    io.log(`    identical identity across all members: ${group.sameIdentity}`)
    for (const member of group.members) {
      io.log(`      ${member.from}  ->  runs/${member.runId}   finalized_at=${member.finalizedAt ?? 'null'}`)
    }
    io.log('    NOT merged (a snapshot would be lost) and NOT counted as two runs (history would be invented).')
  }
}

function renderSkipped(report, io) {
  if (report.skipped.length === 0) return
  io.log(`\nSKIPPED (${report.skipped.length}):`)
  for (const entry of report.skipped) io.log(`  ${entry.name}  (${entry.reason})`)
}

export function runMigrateRunsCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  if (options.error) {
    io.error(`${options.error}\n\nUsage: migrateRuns.mjs [--skill <skill>] [--apply]`)
    return 2
  }

  const mainRoot = resolveMainRepoRoot()
  const outputRoot = outputRootFor(mainRoot, options.skill)
  const plan = planMigration(scanOutputRoot({ outputRoot }))
  const report = applyMigration({ outputRoot, mainRoot, skill: options.skill, plan, dryRun: !options.apply })

  io.log(`run-trace migration — ${options.skill}`)
  io.log(`main root:   ${mainRoot}`)
  io.log(`output root: ${outputRoot}`)
  io.log(`mode:        ${report.dryRun ? 'DRY RUN (pass --apply to migrate)' : 'APPLIED'}`)

  renderMoves(report, io)
  renderSnapshotGroups(report, io)
  renderSkipped(report, io)

  io.log(`\nLATEST POINTERS (${report.latestPointers.length}):`)
  for (const pointer of report.latestPointers) io.log(`  ${pointer.feature}/latest -> ${pointer.runId}`)

  return 0
}

if (isMainModule(import.meta.url)) {
  process.exit(runMigrateRunsCli())
}
