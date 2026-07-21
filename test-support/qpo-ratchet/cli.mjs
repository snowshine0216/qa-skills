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

const USAGE = `Usage: node test-support/qpo-ratchet/cli.mjs [--update | --report | --help]

  (no flag)   Check the current tree against the committed baseline + assignments.
              Exits 0 if compliant, 1 if regressed.
  --update    Prune resolved (now-compliant) entries from baseline.json.
              Refuses (exits 1, writes nothing) if the current tree has a regression.
  --report    Print the full current inventory as JSON. Exits 0.
  --help      Print this message. Exits 0.

Note: renaming an oversized module or function is an unconditional hard
block — the rename produces a brand-new baseline key, so the check reports
it as a NEW violation (ok: false) even though nothing grew. --update refuses
to write in that state. If the rename is intentional, hand-edit baseline.json
to rename the existing entry's path/name (keeping its recorded line count)
instead of waiting for --update to clear it.
`

const DEFAULT_REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url))
const BASELINE_RELATIVE_PATH = 'test-support/qpo-ratchet/baseline.json'
const ASSIGNMENTS_RELATIVE_PATH = 'test-support/qpo-ratchet/assignments.json'

/** Real work, no process.exit. Returns the exit code. */
export async function runCli(argv, options = {}) {
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT
  const log = options.log ?? console.log
  const logError = options.logError ?? console.error
  const flag = parseFlag(argv)

  if (flag.kind === 'unknown') {
    logError(`Unknown flag: ${flag.name}\n\n${USAGE}`)
    return 2
  }
  if (flag.kind === 'help') {
    log(USAGE)
    return 0
  }
  if (flag.kind === 'report') {
    log(JSON.stringify(await buildInventory(repoRoot), null, 2))
    return 0
  }
  if (flag.kind === 'update') return runUpdate(repoRoot, log, logError)
  return runCheck(repoRoot, log, logError)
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
  return { kind: 'unknown', name: argv.join(' ') }
}

async function loadCurrentFindings(repoRoot) {
  const inventory = await buildInventory(repoRoot)
  const files = await listProductionModules(repoRoot)
  const graph = await buildImportGraph(repoRoot, files)
  return { inventory, findings: deriveFindings(inventory.modules, graph) }
}

async function runCheck(repoRoot, log, logError) {
  const baseline = JSON.parse(await readFile(join(repoRoot, BASELINE_RELATIVE_PATH), 'utf8'))
  const assignments = JSON.parse(await readFile(join(repoRoot, ASSIGNMENTS_RELATIVE_PATH), 'utf8'))
  const { findings } = await loadCurrentFindings(repoRoot)

  const comparison = compareToBaseline(baseline, findings)
  const assignmentCheck = validateAssignments(assignments, computeViolationPaths(findings))
  const problems = [...formatComparison(comparison), ...formatAssignmentIssues(assignmentCheck)]

  if (comparison.ok && assignmentCheck.ok) {
    log('OK — no ratchet regressions, all violations assigned.')
    return 0
  }
  logError(['RATCHET REGRESSIONS:', ...problems].join('\n'))
  return 1
}

async function runUpdate(repoRoot, log, logError) {
  const baselinePath = join(repoRoot, BASELINE_RELATIVE_PATH)
  const baseline = JSON.parse(await readFile(baselinePath, 'utf8'))
  const { findings } = await loadCurrentFindings(repoRoot)
  const comparison = compareToBaseline(baseline, findings)

  if (!comparison.ok) {
    logError(
      ['--update refused: the current tree has a regression, not just resolutions.', ...formatComparison(comparison)].join(
        '\n'
      )
    )
    return 1
  }

  const pruned = pruneBaseline(baseline, comparison.resolved)
  await writeFile(baselinePath, `${JSON.stringify(pruned, null, 2)}\n`)
  log(`Pruned ${comparison.staleBaselineEntries.length} stale baseline entr${comparison.staleBaselineEntries.length === 1 ? 'y' : 'ies'}.`)
  return 0
}

// Only entries named in `resolved` are removed; every remaining entry keeps
// its original value byte-for-byte, so the committed diff shows exactly the
// prune and nothing else. Spreads `baseline` first so any top-level key this
// function doesn't know about (future baseline metadata) survives an
// --update untouched, rather than being silently dropped by a hand-written
// exactly-these-keys object literal.
function pruneBaseline(baseline, resolved) {
  const resolvedModulePaths = new Set(resolved.modules.map((m) => m.path))
  const resolvedFunctionKeys = new Set(resolved.functions.map((f) => `${f.path}::${f.name}`))
  const resolvedCycleKeys = new Set(resolved.cycles.map((c) => JSON.stringify(c)))
  const resolvedReverseDepKeys = new Set(resolved.reverseDeps.map((r) => JSON.stringify(r)))
  const resolvedUnresolvableDynamicKeys = new Set(resolved.unresolvableDynamic.map((u) => `${u.file}:${u.line}`))

  return {
    ...baseline,
    oversizedModules: baseline.oversizedModules.filter((m) => !resolvedModulePaths.has(m.path)),
    oversizedFunctions: baseline.oversizedFunctions.filter((f) => !resolvedFunctionKeys.has(`${f.path}::${f.name}`)),
    cycles: baseline.cycles.filter((c) => !resolvedCycleKeys.has(JSON.stringify(c))),
    reverseDeps: baseline.reverseDeps.filter((r) => !resolvedReverseDepKeys.has(JSON.stringify(r))),
    unresolvableDynamic: (baseline.unresolvableDynamic ?? []).filter(
      (u) => !resolvedUnresolvableDynamicKeys.has(`${u.file}:${u.line}`)
    ),
  }
}

function formatComparison(comparison) {
  return [
    ...comparison.newOversizedModules.map((m) => `NEW oversized module: ${m.path} (${m.lines} lines, limit 200)`),
    ...comparison.grownModules.map((m) => `GROWN module: ${m.path} — baseline ${m.baselineLines} -> current ${m.lines} lines`),
    ...comparison.newOversizedFunctions.map((f) => `NEW oversized function: ${f.path} :: ${f.name} (${f.lines} lines, limit 50)`),
    ...comparison.grownFunctions.map(
      (f) => `GROWN function: ${f.path} :: ${f.name} — baseline ${f.baselineLines} -> current ${f.lines} lines`
    ),
    ...comparison.newCycles.map((c) => `NEW import cycle: ${c.join(' -> ')}`),
    ...comparison.newReverseDeps.map((r) => `NEW reverse dependency: ${r.from} -> ${r.to} (${r.kind})`),
    ...comparison.newUnresolvableDynamic.map(
      (u) => `NEW unresolvable dynamic import: ${u.file}:${u.line} (non-literal specifier — cannot be graphed)`
    ),
  ]
}

function formatAssignmentIssues(assignmentCheck) {
  return [
    ...assignmentCheck.unassigned.map((path) => `UNASSIGNED violation (edit assignments.json): ${path}`),
    ...assignmentCheck.unknownBatch.map(({ path, batch }) => `UNKNOWN BATCH "${batch}" assigned to ${path}`),
  ]
}

async function main() {
  const code = await runCli(process.argv.slice(2))
  process.exit(code)
}

const isMainModule = fileURLToPath(import.meta.url) === process.argv[1]
if (isMainModule) {
  main()
}
