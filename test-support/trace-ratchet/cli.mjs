#!/usr/bin/env node
// Enforcing CLI for the trace ratchet (plan S11 §2). The ONLY file in this
// ratchet that performs process I/O — reads the tree and baseline.json, prints,
// exits. Every measurement and comparison lives in the pure modules it composes.
//
// WHY THIS IS NOT `qpo-ratchet/cli.mjs --scope trace`, which is what the prompt
// specifying this work assumed. That CLI's contract is size + dependency
// findings, batch ASSIGNMENTS, `--close-batch`, and facade-import analysis. A
// trace finding has none of them, so a `trace` entry in its `SCOPES` map would
// resolve into a tool that immediately reads an `assignmentsPath` this scope
// does not have. The scope DATA does live in scopes.mjs, as `TRACE_SCOPE`, and
// the file walk and the parser are both reused from qpo-ratchet — what is not
// shared is the four flags that do not apply.
//
// `runCli` does the real work and returns an exit code, with injectable
// repoRoot/log/logError so a test can drive it without a subprocess. The main
// guard below is the only place that reads real argv or calls process.exit, and
// is covered by a subprocess smoke test per this repo's "never mock the module
// under test" rule.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listProductionModules } from '../qpo-ratchet/scope.mjs'
import { TRACE_SCOPE } from '../qpo-ratchet/scopes.mjs'
import { deriveTraceFindings } from './traceAnalysis.mjs'
import { compareTraceBaseline, pruneTraceBaseline } from './traceRatchet.mjs'
import { isMainModule } from '../../lib/isMainModule.mjs'

const USAGE = `Usage: node test-support/trace-ratchet/cli.mjs [--update | --report | --help]

  (no flag)   Check the current tree against test-support/trace-ratchet/baseline.json.
              Exits 0 if compliant, 1 if a trace record was lost.
  --update    Write the improvements: prune violations that have been fixed and
              RAISE the emitter floors the tree has grown past.
              Refuses (exits 1, writes nothing) if anything regressed.
  --report    Print the current findings as JSON. Exits 0.
  --help      Print this message. Exits 0.

What it measures:
  * every call to a spawn function must pass \`runDir\` — spawnAgents.mjs resolves
    it as \`opts?.runDir ?? null\` and both trace halves return early on null, so a
    site that forgets it dispatches a subagent and records nothing.
  * every dispatch branch must run inside its trace bracket, or the stage
    lifecycle AND the invocation record (the parameters the phase ran with) are
    both lost.
  * the per-module count of \`appendTrace\`/\`appendTraceSync\` calls is a FLOOR.
    Fewer than the baseline means instrumentation was deleted.

Accepting a NEW violation is deliberately not reachable by running a command.
--update refuses to write in that state, so loosening the ratchet has to arrive
as a hand edit to baseline.json and show up in the diff.
`

const DEFAULT_REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url))

function parseFlag(argv) {
  if (argv.length === 0) return { kind: 'check' }
  if (argv.length === 1) {
    const [name] = argv
    if (name === '--help' || name === '-h') return { kind: 'help' }
    if (name === '--update') return { kind: 'update' }
    if (name === '--report') return { kind: 'report' }
  }
  return { kind: 'unknown', name: argv.join(' ') }
}

/** Effect: read every in-scope production module across both roots. */
export async function collectSources(repoRoot, scope = TRACE_SCOPE) {
  const perRoot = await Promise.all(scope.productionRoots.map((productionRoot) =>
    listProductionModules(repoRoot, { productionRoot })))

  const paths = [...new Set(perRoot.flat())].sort()
  return Promise.all(paths.map(async (path) => ({ path, source: await readFile(join(repoRoot, path), 'utf8') })))
}

const loadBaseline = async (repoRoot, scope) =>
  JSON.parse(await readFile(join(repoRoot, scope.baselinePath), 'utf8'))

function formatComparison(comparison) {
  const lines = []
  const section = (title, rows, render) => {
    if (rows.length === 0) return
    lines.push(`${title} (${rows.length}):`)
    rows.forEach((row) => lines.push(`  ${render(row)}`))
  }

  section('SPAWN SITES THAT WOULD RECORD NOTHING', comparison.newUntracedSpawnSites,
    (row) => `${row.path}:${row.line} — ${row.callee}(): ${row.reason}`)
  section('DISPATCHES OUTSIDE THE TRACE BRACKET', comparison.newUntracedDispatch,
    (row) => `${row.path}:${row.line} — ${row.reason}`)
  section('MODULES THAT LOST TRACE CALLS', comparison.shrunkEmitters,
    (row) => `${row.path} — ${row.baselineCount} -> ${row.count}`)
  // Never baselineable, so it is reported separately from the ratcheted lists.
  section('SPAWN SITES THIS TOOL COULD NOT VERIFY (never baselined)', comparison.unverifiableSpawnSites,
    (row) => `${row.path}:${row.line} — ${row.callee}(): ${row.reason}`)
  return lines
}

/** Real work, no process.exit. Returns the exit code. */
export async function runCli(argv, options = {}) {
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT
  const log = options.log ?? console.log
  const logError = options.logError ?? console.error
  const scope = options.scope ?? TRACE_SCOPE

  const flag = parseFlag(argv)
  if (flag.kind === 'unknown') {
    logError(`Unknown flag: ${flag.name}\n\n${USAGE}`)
    return 2
  }
  if (flag.kind === 'help') {
    log(USAGE)
    return 0
  }

  const findings = deriveTraceFindings(await collectSources(repoRoot, scope), scope)
  if (flag.kind === 'report') {
    log(JSON.stringify(findings, null, 2))
    return 0
  }

  const baseline = await loadBaseline(repoRoot, scope)
  const comparison = compareTraceBaseline(baseline, findings)

  if (flag.kind === 'update') {
    // Refuses on a regression and writes NOTHING. An --update that "fixed" the
    // baseline by absorbing a new violation would be a ratchet that loosens
    // itself whenever someone runs the maintenance command.
    if (!comparison.ok) {
      logError(['Refusing to update: the tree has regressed.', ...formatComparison(comparison)].join('\n'))
      return 1
    }
    const next = pruneTraceBaseline(baseline, comparison)
    await writeFile(join(repoRoot, scope.baselinePath), `${JSON.stringify(next, null, 2)}\n`, 'utf8')
    log(`Updated ${scope.baselinePath}: ${comparison.staleBaselineEntries.length} entries resolved.`)
    return 0
  }

  if (!comparison.ok) {
    logError(['Trace ratchet FAILED.', ...formatComparison(comparison)].join('\n'))
    return 1
  }

  const emitters = findings.traceEmitters.reduce((sum, row) => sum + row.count, 0)
  log(`Trace ratchet OK — ${emitters} trace calls across ${findings.traceEmitters.length} modules, `
    + `${comparison.staleBaselineEntries.length} baseline entries improvable.`)
  return 0
}

if (isMainModule(import.meta.url)) {
  const code = await runCli(process.argv.slice(2))
  if (code !== 0) process.exit(code)
}
