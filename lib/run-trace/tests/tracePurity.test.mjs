// The purity gate the plan names explicitly for S1: "grep asserts no node:fs
// import in the pure modules".
//
// It matters beyond tidiness. The completeness gate (S6) is a pure reducer over
// the trace, and the dashboard runs it ON DEMAND against a LIVE run directory to
// render a partial report. A pure reducer can be pointed at a half-written run
// and at a fixture with equal confidence; one that reaches for the disk on its
// own cannot, and its "determinism: same input -> byte-identical output" test
// would be measuring the disk instead of the function.
//
// The walk is transitive, because a pure module that imports an impure one is
// impure — the grep in the plan would have missed that.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_LIB = resolve(HERE, '..', '..')

// Every module S1 declares pure, plus S5's llm.mjs and S6's reducer.
//
// THIS LIST IS NOT AUTOMATIC. A module is covered only by being named here, so
// adding report.mjs, status.mjs, the gate, the three reducers and the metric
// registry to it IS the act of putting them under the purity gate. Leaving one
// out does not fail — it silently exempts the module, which is worse.
//
// The walk is transitive, so metrics/index.mjs pulls its four extractor modules
// in, and report.mjs pulls everything it composes.
//
// llm.mjs is the reason lib/cost-tracker/usageParsers.mjs exists: the trace and
// the cost report must apply the SAME "a reported zero is not a measurement"
// rule, and importing it from usageParser.mjs would have dragged `node:fs` into
// a module the S6 reducer runs against live run directories.
const PURE_ENTRY_POINTS = [
  'schema.mjs',
  'events.mjs',
  'digest.mjs',
  'llm.mjs',
  // S6
  'status.mjs',
  'completeness.mjs',
  'completenessChecks.mjs',
  'stageRollup.mjs',
  'artifactLedger.mjs',
  'errorAnalysis.mjs',
  'metrics/index.mjs',
  'report.mjs',
  // S7. The cross-run index is the one place a run's numbers are put beside
  // another's, so it is where a stray disk read or clock read would do the most
  // damage: the eligibility verdict decides what enters an aggregate, and a
  // verdict that varied with the environment would make the aggregate
  // unreproducible without changing a single input.
  'eligibility.mjs',
  'crossRunIndex.mjs',
  'prune.mjs',
  // S9. The dashboard view model decides what a phase row SAYS, and it is
  // pointed at live run directories through the server — the same "half-written
  // run and fixture are one operation" property the S6 reducer needs. A stray
  // clock read here would also make a recovered phase's label depend on when
  // the page was refreshed.
  'dashboard/viewModel.mjs',
  // The consolidated annotation view. Same reason, one step further out: it is
  // handed record sets the edge collected, so a disk read here would let the
  // digest disagree with the sets it was given.
  'dashboard/annotationDigest.mjs',
  // The provenance comparison. It is handed a committed report and a fresh
  // reduction of the same directory and compares them; a disk read here would
  // let it compare something other than the two reports it was given, which is
  // the exact failure it exists to detect.
  'dashboard/reportProvenance.mjs',
  // The invocation reducer and the operator-request model. Both are folded into
  // report.mjs, which the dashboard runs on demand against a LIVE run directory,
  // so a disk or clock read in either would break the same property the rest of
  // this list protects. operatorRequest.mjs hashes, which is why node:crypto is
  // deliberately absent from IMPURE_BUILTINS below.
  'invocations.mjs',
  'operatorRequest.mjs',
]

// node: builtins that either touch the world or make output depend on when it
// ran. `node:crypto` is deliberately absent — hashing is deterministic and takes
// no input from outside its arguments.
const IMPURE_BUILTINS = [
  'node:fs', 'node:fs/promises', 'fs', 'fs/promises',
  'node:child_process', 'child_process',
  'node:os', 'os',
  'node:http', 'node:https', 'node:net', 'node:dgram',
  'node:process', 'node:worker_threads',
]

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s[^\n]*?from\s+['"]([^'"]+)['"]/g

const importsOf = (source) => [...source.matchAll(IMPORT_RE)].map((match) => match[1])

function walkPure(entryPoints) {
  const seen = new Map()
  const queue = entryPoints.map((name) => join(HERE, '..', name))

  while (queue.length > 0) {
    const filePath = queue.shift()
    if (seen.has(filePath)) continue
    const source = readFileSync(filePath, 'utf8')
    const specifiers = importsOf(source)
    seen.set(filePath, { source, specifiers })
    for (const specifier of specifiers) {
      if (specifier.startsWith('.')) queue.push(resolve(dirname(filePath), specifier))
    }
  }
  return seen
}

describe('S1 trace-contract modules are pure', () => {
  const modules = walkPure(PURE_ENTRY_POINTS)
  const label = (filePath) => relative(REPO_LIB, filePath)

  it('imports no filesystem, process or network builtin, transitively', () => {
    const offenders = [...modules].flatMap(([filePath, { specifiers }]) =>
      specifiers
        .filter((specifier) => IMPURE_BUILTINS.includes(specifier))
        .map((specifier) => `${label(filePath)} imports ${specifier}`))

    expect(offenders, offenders.join('\n')).toEqual([])
  })

  it('reads nothing from the ambient environment', () => {
    const offenders = [...modules]
      .filter(([, { source }]) => /process\.env|process\.cwd|process\.argv/.test(source))
      .map(([filePath]) => label(filePath))

    expect(offenders, `ambient input makes the reducer non-reproducible: ${offenders.join(', ')}`).toEqual([])
  })

  it('reads no clock — a record timestamp is a parameter, exactly as in cost-tracker', () => {
    const offenders = [...modules]
      .filter(([, { source }]) => /\bDate\.now\(|new Date\(\s*\)|performance\.now\(/.test(source))
      .map(([filePath]) => label(filePath))

    expect(offenders, `clock read makes output depend on when it ran: ${offenders.join(', ')}`).toEqual([])
  })

  it('reaches outside lib/ for nothing at all', () => {
    const offenders = [...modules]
      .map(([filePath]) => filePath)
      .filter((filePath) => relative(REPO_LIB, filePath).startsWith('..'))
      .map((filePath) => filePath)

    expect(offenders, offenders.join('\n')).toEqual([])
  })

  it('actually walked past the entry points — a silent no-op would pass every check above', () => {
    expect(modules.size).toBeGreaterThan(PURE_ENTRY_POINTS.length)
    const walked = [...modules.keys()].map(label)
    expect(walked).toContain('run-trace/schema.mjs')
    expect(walked).toContain('run-trace/events.mjs')
    expect(walked).toContain('run-trace/digest.mjs')
    expect(walked).toContain('run-trace/llm.mjs')
    expect(walked).toContain('run-trace/report.mjs')
    expect(walked).toContain('run-trace/status.mjs')
    expect(walked).toContain('run-trace/completeness.mjs')
    expect(walked).toContain('cost-tracker/usageParsers.mjs')
    // The join that makes the S6 gate non-circular: events.mjs must normalize
    // attempts through the cost tracker's own module, not a private copy.
    expect(walked).toContain('cost-tracker/lifecycle.mjs')
    // Transitively reached through metrics/index.mjs — proof the registry's own
    // extractors are inside the gate rather than beside it.
    expect(walked).toContain('run-trace/metrics/timingMetrics.mjs')
    // S7: the eligibility floor is reached through the index, proving the
    // decision that gates every aggregate is inside the purity closure.
    expect(walked).toContain('run-trace/eligibility.mjs')
    // S9: the dashboard's rendering decisions are inside the closure, so the
    // page is a pure function of the report and the index.
    expect(walked).toContain('run-trace/dashboard/viewModel.mjs')
  })

  // The reducer runs against LIVE run directories and against fixtures. If it
  // could reach the disk on its own, "point it at a half-written run" and "point
  // it at a fixture" would stop being the same operation.
  it('leaves every I/O module OUT of the pure closure', () => {
    const walked = [...modules.keys()].map(label)

    for (const impure of ['run-trace/writer.mjs', 'run-trace/reportIo.mjs', 'run-trace/runRegistry.mjs', 'run-trace/indexIo.mjs']) {
      expect(walked, `${impure} must not be reachable from a pure entry point`).not.toContain(impure)
    }
  })
})
