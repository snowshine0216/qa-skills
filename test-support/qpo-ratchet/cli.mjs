#!/usr/bin/env node
// Enforcing CLI for the qa-plan-orchestrator size + dependency ratchet
// (WS0-3). This is the ONLY file in the ratchet core that performs process
// I/O (reads/writes baseline.json and assignments.json, prints, exits) — all
// measurement and comparison logic lives in the pure modules it composes.
//
// `runCli` does the real work and returns an exit code; it takes an
// injectable `repoRoot`/`log`/`logError` so tests can call it directly
// against a throwaway tree without spawning a subprocess. The main guard
// below is the only place that reads real argv/cwd or calls process.exit —
// covered by a dedicated subprocess smoke test, per this repo's "never mock
// the module under test" rule.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildInventory } from './inventory.mjs'
import { listProductionModules } from './scope.mjs'
import { buildImportGraph } from './importGraph.mjs'
import { compareToBaseline, deriveFindings, computeViolationPaths, validateAssignments } from './ratchet.mjs'
import { checkBatchClosure } from './batchClosure.mjs'
import { deriveFacadeFindings, compareFacadeToBaseline } from './facadeImportAnalysis.mjs'
import { pruneBaseline } from './baselinePruning.mjs'
import { formatComparison, formatAssignmentIssues, formatClosureViolations } from './reportFormat.mjs'
import { formatFacadeFindings, formatUnresolvableChains } from './reportFormat.mjs'
import { isMainModule } from '../../lib/isMainModule.mjs'
import { resolveScope, QPO_SCOPE } from './scopes.mjs'

const USAGE = `Usage: node test-support/qpo-ratchet/cli.mjs [--update | --report | --help | --close-batch <batch-id>]

  --scope <id>  Which tree to measure: qpo (default) or qbt.
  (no flag)   Check the current tree against the committed baseline + assignments.
              Exits 0 if compliant, 1 if regressed.
  --update    Prune resolved (now-compliant) entries from baseline.json.
              Refuses (exits 1, writes nothing) if the current tree has a regression.
  --report    Print the full current inventory as JSON. Exits 0.
  --close-batch <batch-id>
              Enforce ABSOLUTE compliance for every violation assigned to
              <batch-id> in assignments.json: module <=200 lines, every
              function <=50 lines — regardless of baseline.json. Also runs
              the normal regression check, so closing a batch cannot pass
              while some OTHER file has regressed. Exits 0 only if the batch
              is fully compliant and nothing else regressed. Exits 1 naming
              each still-noncompliant file/function with its current value
              and limit. Exits 2 on an unknown batch id, listing the valid
              ids from assignments.json.
  --help      Print this message. Exits 0.

Note: renaming an oversized module or function is an unconditional hard
block — the rename produces a brand-new baseline key, so the check reports
it as a NEW violation (ok: false) even though nothing grew. --update refuses
to write in that state. If the rename is intentional, hand-edit baseline.json
to rename the existing entry's path/name (keeping its recorded line count)
instead of waiting for --update to clear it.
`

const DEFAULT_REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url))

// A leading `--scope <id>` is consumed here and the REMAINING argv is parsed
// exactly as before, so every pre-existing invocation and every pinned
// parseFlag behavior (unknown flag -> exit 2, bare --update, --close-batch
// <id>) is byte-identical when the flag is absent.
function splitScope(argv) {
  if (argv[0] !== '--scope') return { scopeId: QPO_SCOPE.id, rest: argv }
  return { scopeId: argv[1], rest: argv.slice(2) }
}

/** Real work, no process.exit. Returns the exit code. */
export async function runCli(argv, options = {}) {
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT
  const log = options.log ?? console.log
  const logError = options.logError ?? console.error

  const { scopeId, rest } = splitScope(argv)
  let scope
  try {
    scope = resolveScope(scopeId)
  } catch (err) {
    logError(`${err.message}\n\n${USAGE}`)
    return 2
  }

  const flag = parseFlag(rest)
  if (flag.kind === 'unknown') {
    logError(`Unknown flag: ${flag.name}\n\n${USAGE}`)
    return 2
  }
  if (flag.kind === 'help') {
    log(USAGE)
    return 0
  }
  if (flag.kind === 'report') {
    log(JSON.stringify(await buildInventory(repoRoot, scope), null, 2))
    return 0
  }
  if (flag.kind === 'update') return runUpdate(repoRoot, scope, log, logError)
  if (flag.kind === 'close-batch') return runCloseBatch(repoRoot, scope, flag.batchId, log, logError)
  return runCheck(repoRoot, scope, log, logError)
}

function parseFlag(argv) {
  if (argv.length === 0) return { kind: 'check' }
  if (argv.length === 1) {
    const [name] = argv
    if (name === '--help' || name === '-h') return { kind: 'help' }
    if (name === '--update') return { kind: 'update' }
    if (name === '--report') return { kind: 'report' }
    return { kind: 'unknown', name }
  }
  if (argv.length === 2 && argv[0] === '--close-batch') return { kind: 'close-batch', batchId: argv[1] }
  return { kind: 'unknown', name: argv.join(' ') }
}

async function loadCurrentFindings(repoRoot, scope) {
  const inventory = await buildInventory(repoRoot, scope)
  const files = await listProductionModules(repoRoot, scope)
  const graph = await buildImportGraph(repoRoot, files, scope)
  return {
    inventory,
    findings: deriveFindings(inventory.modules, graph, scope.entrypoints),
    facade: deriveFacadeFindings(inventory.modules, scope),
  }
}

// Facade-routed imports are gated exactly like the other findings (own
// baseline list, new ones fail the run) EXCEPT unresolvableChains, which are
// never baselined — an import the analysis could not verify must always
// surface, never silently pass just because nobody added it to a baseline.
function facadeProblems(baseline, facade) {
  const facadeComparison = compareFacadeToBaseline(baseline.facadeRoutedImports, facade.facadeRoutedImports)
  const ok = facadeComparison.ok && facade.unresolvableChains.length === 0
  const lines = [...formatFacadeFindings(facadeComparison), ...formatUnresolvableChains(facade.unresolvableChains)]
  return { ok, lines, facadeComparison }
}

async function runCheck(repoRoot, scope, log, logError) {
  const baseline = JSON.parse(await readFile(join(repoRoot, scope.baselinePath), 'utf8'))
  const assignments = JSON.parse(await readFile(join(repoRoot, scope.assignmentsPath), 'utf8'))
  const { findings, facade } = await loadCurrentFindings(repoRoot, scope)

  const comparison = compareToBaseline(baseline, findings)
  const assignmentCheck = validateAssignments(assignments, computeViolationPaths(findings))
  const facadeCheck = facadeProblems(baseline, facade)
  const problems = [...formatComparison(comparison), ...formatAssignmentIssues(assignmentCheck), ...facadeCheck.lines]

  if (comparison.ok && assignmentCheck.ok && facadeCheck.ok) {
    log('OK — no ratchet regressions, all violations assigned.')
    return 0
  }
  logError(['RATCHET REGRESSIONS:', ...problems].join('\n'))
  return 1
}

async function runUpdate(repoRoot, scope, log, logError) {
  const baselinePath = join(repoRoot, scope.baselinePath)
  const baseline = JSON.parse(await readFile(baselinePath, 'utf8'))
  const { findings, facade } = await loadCurrentFindings(repoRoot, scope)
  const comparison = compareToBaseline(baseline, findings)
  const facadeCheck = facadeProblems(baseline, facade)

  if (!comparison.ok || !facadeCheck.ok) {
    logError(
      [
        '--update refused: the current tree has a regression, not just resolutions.',
        ...formatComparison(comparison),
        ...facadeCheck.lines,
      ].join('\n')
    )
    return 1
  }

  const pruned = pruneBaseline(baseline, comparison.resolved, facadeCheck.facadeComparison.removed)
  await writeFile(baselinePath, `${JSON.stringify(pruned, null, 2)}\n`)
  const staleCount = comparison.staleBaselineEntries.length + facadeCheck.facadeComparison.removed.length
  log(`Pruned ${staleCount} stale baseline entr${staleCount === 1 ? 'y' : 'ies'}.`)
  return 0
}

// Closes a batch: unknown batch id is a usage error (exit 2, resolved
// straight from assignments.json — no need to build the inventory first).
// Otherwise runs the SAME regression check as the no-flag path, plus the
// absolute-limits closure check, and fails (exit 1) if either is unhappy —
// so closing a batch can never pass while some other file has regressed.
async function runCloseBatch(repoRoot, scope, batchId, log, logError) {
  const assignments = JSON.parse(await readFile(join(repoRoot, scope.assignmentsPath), 'utf8'))
  const baseline = JSON.parse(await readFile(join(repoRoot, scope.baselinePath), 'utf8'))
  const { inventory, findings, facade } = await loadCurrentFindings(repoRoot, scope)

  const closure = checkBatchClosure(assignments, inventory.modules, batchId)
  if (closure.unknownBatch) {
    logError(`Unknown batch id "${batchId}". Valid batch ids: ${closure.validBatchIds.join(', ')}`)
    return 2
  }

  const comparison = compareToBaseline(baseline, findings)
  const assignmentCheck = validateAssignments(assignments, computeViolationPaths(findings))
  const facadeCheck = facadeProblems(baseline, facade)
  const problems = [
    ...formatComparison(comparison),
    ...formatAssignmentIssues(assignmentCheck),
    ...formatClosureViolations(closure),
    ...facadeCheck.lines,
  ]

  if (comparison.ok && assignmentCheck.ok && closure.ok && facadeCheck.ok) {
    log(`OK — batch ${batchId} is fully compliant (absolute limits) and no ratchet regressions elsewhere.`)
    return 0
  }
  logError([`BATCH ${batchId} NOT CLOSED:`, ...problems].join('\n'))
  return 1
}

async function main() {
  const code = await runCli(process.argv.slice(2))
  process.exit(code)
}

if (isMainModule(import.meta.url)) {
  main()
}
