#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import * as fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { resolveInputs } from './lib/resolveInputs.mjs'
import { validateInputs } from './lib/validateInputs.mjs'
import { loadExistingPatterns } from './lib/loadExistingPatterns.mjs'
import { dispatchGapAnalyzer } from './lib/dispatchGapAnalyzer.mjs'
import { applyGapFindingsToFs } from './lib/applyGapFindingsToFs.mjs'
import { readRunJson, writeRunJson, initRunJson, markPhase } from './lib/runManifestState.mjs'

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
    } else if (arg === '--resume') {
      resume = true
      i++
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

  if (!mode && !issueKey) {
    fatal('Error: provide an <ISSUE_KEY> or --backfill <file>. Run with --help for usage.')
  }

  if (!mode) mode = 'single'

  return { mode, issueKey, resume, backfillFile }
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

async function main() {
  const repoRoot = process.env.GAP_MINER_REPO_ROOT
    ?? execSync(`git -C "${SCRIPT_DIR}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim()

  const args = parseArgs(process.argv.slice(2))

  if (args.mode === 'single') {
    if (!ISSUE_KEY_RE.test(args.issueKey)) {
      fatal(`Error: invalid issue key '${args.issueKey}'. Expected Jira key format.`)
    }
    await runSingleFeature(args.issueKey, { resume: args.resume }, repoRoot)
  } else {
    const keys = readBackfillKeys(args.backfillFile)
    for (const k of keys) {
      await runSingleFeature(k, { resume: false }, repoRoot)
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error(err.message)
    process.exit(err.exitCode ?? 1)
  })
}
