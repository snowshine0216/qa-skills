#!/usr/bin/env node
// The qa-plan-orchestrator entry point for S6's reducer.
//
// It lives in the SKILL, not in lib/, because the pipeline is a skill fact.
// lib/run-trace/ is shared infrastructure (plan R4) — qa-browser-test will own a
// different phase list — so the gate takes its reserved row set as a parameter
// and this module is what supplies qa-plan-orchestrator's.
//
// FEATURE MODE ENUMERATES runs/ BY DIRECTORY LISTING, never through the `latest`
// pointer. `latest` is written only on finalize, so following it would make
// every mid-flight and every abandoned run invisible — and three runs on disk
// have carried `finalized_at: null` for months. Making those visible is a
// requirement of the plan, not a nicety (decision 13).
//
// Contract:
//   exit 0  every reported run passed the gate, or is legitimately not evaluable
//   exit 1  at least one evaluated run has completeness violations
//   exit 2  usage error
//   exit 3  nothing to report on
import { statSync } from 'node:fs'
import { collectRunInputs, generateRunReport } from '../../../../../lib/run-trace/reportIo.mjs'
import { listFeatureRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { readGeneratorStamp } from '../generator/generatorEnv.mjs'
import { TRACE_PIPELINE, tracePipelineFor } from '../workflowState/phasePipeline.mjs'

function pipelineForCommittedReport(runDir) {
  const { runJson } = collectRunInputs(runDir)
  return runJson ? tracePipelineFor(readGeneratorStamp(runJson)) : TRACE_PIPELINE
}

const SKILL = 'qa-plan-orchestrator'

const USAGE = `Usage: runReportCli.mjs (--run-dir <dir> | --feature <KEY>) [options]

  --run-dir <dir>        Report on one run directory
  --feature <KEY>        Report on EVERY run of a feature, enumerated by directory
  --generated-at <iso>   OVERRIDE the report timestamp and the staleness "now" (reproducible output).
                         Omitted, the writer stamps the real clock — see reportIo.mjs
  --main-root <dir>      Override the resolved main repo root (feature mode)
`

export function parseArgs(argv = []) {
  const options = { runDir: '', feature: '', generatedAt: '', mainRoot: '' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--run-dir') options.runDir = argv[++index] || ''
    else if (arg === '--feature') options.feature = argv[++index] || ''
    else if (arg === '--generated-at') options.generatedAt = argv[++index] || ''
    else if (arg === '--main-root') options.mainRoot = argv[++index] || ''
    else return { error: `Unknown option: ${arg}` }
  }
  if (Boolean(options.runDir) === Boolean(options.feature)) {
    return { error: 'exactly one of --run-dir and --feature is required' }
  }
  // Validated HERE and not at the write boundary, because this is an argument
  // fault and the CLI is where a usage error can print the usage text and exit 2.
  //
  // Unvalidated it was a way to manufacture provenance. The raw string is written
  // straight into `generated_at`, where reportProvenance's `isStamped` accepts any
  // non-empty string — so `--generated-at yesterday` produced a report the
  // dashboard reads as ORIGIN ESTABLISHED, while classifyRunStatus got an
  // unparseable `now`, treated it as null and answered `abandoned`. A typo
  // therefore fabricated both the provenance and the status. Harmless while the
  // flag was the only way to get a stamp at all; load-bearing now that a stamp is
  // a real discriminator.
  if (options.generatedAt && !Number.isFinite(Date.parse(options.generatedAt))) {
    return { error: `--generated-at must be a parseable timestamp, got ${JSON.stringify(options.generatedAt)}` }
  }
  return options
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

// One line per run: the two facts a reader triages on (status, gate verdict),
// then the record's size, then the violation types — so a failure is actionable
// without opening the JSON.
//
// THE SIZE IS REPORTED, NEVER GATED. It is the ~100 KB budget the run-trace
// layer has only ever stated in prose, and BCIN-8194's record is already 103,476
// bytes — past it. A threshold would therefore fail on its first run and be
// switched off the same day, so this prints the measurement and lets the reader
// judge. observedIo.mjs's screenshot arithmetic is the decision that rests on
// this number, and it needs the number rather than a verdict.
//
// It is stdout, beside the run, not a stderr warning: this is a measurement of a
// healthy run, and DURABLE_RECORD_SKIPPED is a fault. The violation types stay
// LAST so a comma-joined list is never followed by another field.
function describe(report, recordBytes) {
  const { completeness: gate, run } = report
  const types = [...new Set(gate.violations.map((violation) => violation.type))]
  const detail = types.length > 0 ? `  ${types.join(',')}` : ''
  return `${run.run_id}  ${run.status}  ${gate.verdict}  ${gate.violations.length} violation(s)`
    + `  record ${recordBytes} B${detail}`
}

function resolveTargets(options) {
  if (options.runDir) {
    return isDirectory(options.runDir)
      ? { dirs: [options.runDir] }
      : { error: `NO_RUN_DIR: ${options.runDir} is not a readable run directory.` }
  }

  const mainRoot = options.mainRoot || resolveMainRepoRoot()
  const { runs, error } = listFeatureRuns({ mainRoot, skill: SKILL, feature: options.feature })
  // A runs/ directory that could not be LISTED is not a feature with no runs.
  // Both used to answer NO_RUNS_FOUND and exit 3 — a chmod reported as an empty
  // history, which is the failure the run-trace layer exists to remove.
  if (error) {
    return { error: `RUNS_ROOT_UNREADABLE: could not list ${SKILL}/${options.feature}'s runs — ${error}` }
  }

  const dirs = runs.map((entry) => entry.runDir)
  return dirs.length > 0
    ? { dirs }
    : { error: `NO_RUNS_FOUND: ${SKILL}/${options.feature} has no run directory on disk.` }
}

export function runReportCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  if (options.error) {
    io.error(`${options.error}\n\n${USAGE}`)
    return 2
  }

  const targets = resolveTargets(options)
  if (targets.error) {
    io.error(targets.error)
    return 3
  }

  const results = targets.dirs.map((runDir) => generateRunReport({
    runDir,
    pipeline: pipelineForCommittedReport(runDir),
    generatedAt: options.generatedAt || null,
  }))

  for (const result of results) {
    io.log(describe(result.report, result.recordBytes))
    // Same line, same stream and same silence-when-fine as the qa-browser-test
    // twin. STDERR and no exit-code change: an unmanaged directory is a
    // legitimate caller, but the durable record outliving output/ is the whole
    // point of that tier, and skipping it used to be recorded nowhere.
    if (result.durableSkipped) io.error(`DURABLE_RECORD_SKIPPED: ${result.durableSkipped}`)
  }

  return results.some((result) => result.report.completeness.verdict === 'fail') ? 1 : 0
}

if (isMainModule(import.meta.url)) {
  process.exit(runReportCli())
}
