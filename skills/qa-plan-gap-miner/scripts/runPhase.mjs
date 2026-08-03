#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { execSync } from 'node:child_process'
import * as fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { resolveInputs } from './lib/resolveInputs.mjs'
import { validateInputs } from './lib/validateInputs.mjs'
import { loadExistingPatterns } from './lib/loadExistingPatterns.mjs'
import { dispatchGapAnalyzer } from './lib/dispatchGapAnalyzer.mjs'
import { applyGapFindingsToFs } from './lib/applyGapFindingsToFs.mjs'
import { buildBoundaryClassProposals } from './lib/buildBoundaryClassProposal.mjs'
import { writeFileAtomicSync } from '../../../lib/json-io.mjs'
import { readRunJson, writeRunJson, initRunJson, markPhase } from './lib/runManifestState.mjs'
import { resolvePlanPair } from './lib/resolvePlanPair.mjs'
import { validateComparePlans } from './lib/validateComparePlans.mjs'
import { dispatchPlanComparator } from './lib/dispatchPlanComparator.mjs'
import { applyPlanComparisonToFs } from './lib/applyPlanComparisonToFs.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { applyComparisonPromotionToFs } from './lib/applyComparisonPromotionToFs.mjs'

const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]*-\d+$/
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

class FatalError extends Error {
  constructor(message, exitCode = 1) {
    super(message)
    this.exitCode = exitCode
  }
}

const fatal = (msg, code = 1) => { throw new FatalError(msg, code) }

function parseArgs(argv) {
  let mode = null
  let issueKey = null
  let resume = false
  let backfillFile = null
  let planAPath = null
  let planBPath = null
  let comparisonPath = null
  let outputDir = null

  let i = 0
  while (i < argv.length) {
    const arg = argv[i]
    if (arg === '--backfill') {
      // Mirrors ADR-0005 expectValue rule: reject --prefixed args to prevent flag stealing.
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        fatal('Error: --backfill requires a file path')
      }
      backfillFile = argv[i + 1]
      mode = 'backfill'
      i += 2
    } else if (arg === '--compare-plans') {
      if (i + 2 >= argv.length || argv[i + 1].startsWith('--') || argv[i + 2].startsWith('--')) {
        fatal('Error: --compare-plans requires two file paths: <plan_a> <plan_b>')
      }
      planAPath = argv[i + 1]
      planBPath = argv[i + 2]
      mode = 'compare-plans'
      i += 3
    } else if (arg === '--resume') {
      resume = true
      i++
    } else if (arg === '--from-plan-comparison') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        fatal('Error: --from-plan-comparison requires a JSON file path')
      }
      comparisonPath = argv[i + 1]
      mode = 'promote-comparison'
      i += 2
    } else if (arg === '--output') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        fatal('Error: --output requires a directory path')
      }
      outputDir = argv[i + 1]
      i += 2
    } else if (!arg.startsWith('--')) {
      issueKey = arg
      i++
    } else {
      fatal(`Error: unknown flag '${arg}'`)
    }
  }

  // Mutual exclusion checks
  if (mode === 'backfill' && issueKey) {
    fatal('Error: --backfill cannot be combined with a positional issue key')
  }
  if (mode === 'backfill' && resume) {
    fatal('Error: --resume is per-feature and cannot be combined with --backfill')
  }
  if (mode === 'compare-plans' && issueKey) {
    fatal('Error: --compare-plans cannot be combined with a positional issue key')
  }
  if (mode === 'compare-plans' && backfillFile) {
    fatal('Error: --compare-plans cannot be combined with --backfill')
  }
  if (mode === 'promote-comparison' && (issueKey || backfillFile || planAPath || resume)) {
    fatal('Error: --from-plan-comparison cannot be combined with other modes or --resume')
  }
  if (mode === 'promote-comparison' && !outputDir) {
    fatal('Error: --from-plan-comparison requires --output <dir>')
  }
  if (outputDir && mode !== 'promote-comparison') {
    fatal('Error: --output is only valid with --from-plan-comparison')
  }

  if (!mode && !issueKey) {
    fatal('Error: provide an <ISSUE_KEY>, --backfill <file>, or --compare-plans <a> <b>. Run with --help for usage.')
  }

  if (!mode) mode = 'single'

  return { mode, issueKey, resume, backfillFile, planAPath, planBPath, comparisonPath, outputDir }
}

function readBackfillKeys(filePath) {
  if (!existsSync(filePath)) fatal(`Error: --backfill file not found at ${filePath}`)
  const txt = readFileSync(filePath, 'utf8')
  const keys = txt.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
  if (keys.length === 0) fatal(`Error: --backfill file at ${filePath} contains zero issue keys`)
  for (const k of keys) {
    if (!ISSUE_KEY_RE.test(k)) fatal(`Error: invalid issue key '${k}' in backfill file`)
  }
  return keys
}

// Task 8 Step 3 (I/O edge for the PURE buildBoundaryClassProposals): findings
// that falsify a value-equivalence claim become a REVIEWABLE sidecar beside
// gap_findings.json. The standing boundary-class registry is never written by
// runtime code — promotion is the knowledge curator's reviewed decision.
function emitBoundaryProposals(findingsPath, runDir, issueKey) {
  const findings = JSON.parse(readFileSync(findingsPath, 'utf8'))
  const proposals = buildBoundaryClassProposals(findings.gaps_found, { issueKey })
  const proposalsPath = join(runDir, 'boundary_class_proposals.json')
  if (proposals.length === 0) {
    // A --resume re-run can find zero proposals where a prior run found some
    // (findings changed underneath it). Remove the stale file rather than
    // leaving a re-run's gap_findings.json beside another run's proposals.
    if (existsSync(proposalsPath)) rmSync(proposalsPath)
    return
  }
  const doc = {
    schema_version: 1,
    feature_key: issueKey,
    generated_at: new Date().toISOString(),
    proposals,
  }
  writeFileAtomicSync(proposalsPath, `${JSON.stringify(doc, null, 2)}\n`)
  console.log(`[phase2] ${proposals.length} boundary-class proposal(s) -> boundary_class_proposals.json (reviewable; the registry is never edited by runtime code)`)
}

async function runSingleFeature(issueKey, { resume }, repoRoot) {
  const paths = resolveInputs(issueKey, repoRoot)
  const val = validateInputs(paths, fs)
  if (!val.ok) fatal(val.error)
  for (const w of (val.warnings || [])) console.warn(`Warning: ${w}`)

  mkdirSync(paths.runDir, { recursive: true })

  const existing = loadExistingPatterns(paths.knowledgeDir, fs)
  const runJsonPath = join(paths.runDir, 'run.json')
  const run = (resume && existsSync(runJsonPath))
    ? readRunJson(paths.runDir)
    : initRunJson(paths, existing)
  writeRunJson(paths.runDir, run)

  // Phase 1 (manifest emit) — skip only if --resume AND already complete
  if (!(resume && run.phases && run.phases.phase1 === 'complete')) {
    dispatchGapAnalyzer({
      issueKey,
      planPath: paths.planPath,
      defectsPath: paths.defectsPath,
      ledgerPath: paths.ledgerPath,
      knowledgeDir: paths.knowledgeDir,
      existingPatterns: existing.patternIds.map(id => ({ pattern_id: id, status: existing.statuses[id] })),
      runDir: paths.runDir,
    })
    markPhase(paths.runDir, 'phase1', 'manifest_emitted')
  }

  // Phase 2 — proceed when gap_findings.json exists; otherwise distinguish two cases.
  const findingsPath = join(paths.runDir, 'gap_findings.json')
  if (existsSync(findingsPath)) {
    markPhase(paths.runDir, 'phase1', 'complete')
    await applyGapFindingsToFs({ findingsPath, paths, existing, repoRoot })
    emitBoundaryProposals(findingsPath, paths.runDir, issueKey)
    markPhase(paths.runDir, 'phase2', 'complete')
  } else {
    const currentRun = readRunJson(paths.runDir)
    if (currentRun.phases && currentRun.phases.phase1 === 'complete') {
      // State corruption: marker says phase1 done but findings file is gone.
      fatal(`Error: gap_findings.json missing at ${findingsPath} but phase1 marked complete — state corrupted; remove run.json to restart`, 1)
    }
    // Normal first-run path: manifest emitted, subagent hasn't written findings yet.
    console.log(`[phase1] manifest emitted; awaiting subagent output at ${findingsPath}`)
  }
}

function runComparePlans({ planAPath, planBPath, resume }, repoRoot) {
  const paths = resolvePlanPair(planAPath, planBPath, repoRoot)
  const val = validateComparePlans(paths, fs)
  if (!val.ok) fatal(val.error)
  for (const w of (val.warnings || [])) console.warn(`Warning: ${w}`)

  mkdirSync(paths.runDir, { recursive: true })

  const runJsonPath = join(paths.runDir, 'run.json')
  const run = (resume && existsSync(runJsonPath))
    ? JSON.parse(readFileSync(runJsonPath, 'utf8'))
    : {
        schema_version: 1,
        mode: 'compare-plans',
        plan_a_label: paths.labelA,
        plan_b_label: paths.labelB,
        started_at: new Date().toISOString(),
        phases: { phase0: 'complete', phase1: 'pending', phase2: 'pending' },
        inputs: { plan_a_path: paths.planAPath, plan_b_path: paths.planBPath },
        resume_from: null,
      }
  fs.writeFileSync(runJsonPath, JSON.stringify(run, null, 2))

  // Phase 1 — manifest emit (skip only on --resume after prior completion)
  if (!(resume && run.phases && run.phases.phase1 === 'complete')) {
    dispatchPlanComparator({
      planAPath: paths.planAPath,
      planBPath: paths.planBPath,
      labelA: paths.labelA,
      labelB: paths.labelB,
      runDir: paths.runDir,
    })
    const updated1 = { ...run, phases: { ...run.phases, phase1: 'manifest_emitted' } }
    fs.writeFileSync(runJsonPath, JSON.stringify(updated1, null, 2))
  }

  // Phase 2 — proceed only when plan_comparison.json exists.
  const findingsPath = join(paths.runDir, 'plan_comparison.json')
  if (existsSync(findingsPath)) {
    const refreshed = JSON.parse(readFileSync(runJsonPath, 'utf8'))
    fs.writeFileSync(runJsonPath, JSON.stringify({ ...refreshed, phases: { ...refreshed.phases, phase1: 'complete' } }, null, 2))
    const res = applyPlanComparisonToFs({ findingsPath, runDir: paths.runDir, labelA: paths.labelA, labelB: paths.labelB })
    if (res) {
      const after = JSON.parse(readFileSync(runJsonPath, 'utf8'))
      fs.writeFileSync(runJsonPath, JSON.stringify({ ...after, phases: { ...after.phases, phase2: 'complete' } }, null, 2))
      console.log(`REPORT: ${res.reportPath}`)
      console.log(`Counts: missing=${res.counts.missing} partially_covered=${res.counts.partially_covered} already_covered=${res.counts.already_covered} skipped=${res.counts.skipped}`)
    }
  } else {
    const currentRun = JSON.parse(readFileSync(runJsonPath, 'utf8'))
    if (currentRun.phases && currentRun.phases.phase1 === 'complete') {
      fatal(`Error: plan_comparison.json missing at ${findingsPath} but phase1 marked complete — state corrupted; remove run.json to restart`, 1)
    }
    console.log(`[phase1] manifest emitted; awaiting subagent output at ${findingsPath}`)
  }
}

async function main() {
  const repoRoot = process.env.GAP_MINER_REPO_ROOT
    ?? execSync(`git -C "${SCRIPT_DIR}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim()

  const args = parseArgs(process.argv.slice(2))

  if (args.mode === 'single') {
    if (!ISSUE_KEY_RE.test(args.issueKey)) {
      fatal(`Error: invalid issue key '${args.issueKey}'. Expected Jira key format.`)
    }
    await runSingleFeature(args.issueKey, { resume: args.resume }, repoRoot)
  } else if (args.mode === 'compare-plans') {
    runComparePlans({ planAPath: args.planAPath, planBPath: args.planBPath, resume: args.resume }, repoRoot)
  } else if (args.mode === 'promote-comparison') {
    const result = applyComparisonPromotionToFs({ comparisonPath: args.comparisonPath, outputDir: args.outputDir })
    console.log(`XF_PROPOSALS: ${result.proposals.length}`)
    console.log(`XF_REJECTED: ${result.rejected.length}`)
    console.log(`OUTPUT: ${result.outputDir}`)
  } else {
    const keys = readBackfillKeys(args.backfillFile)
    for (const k of keys) {
      await runSingleFeature(k, { resume: false }, repoRoot)
    }
  }
}

if (isMainModule(import.meta.url)) {
  main().catch(err => {
    console.error(err.message)
    process.exit(err.exitCode ?? 1)
  })
}
