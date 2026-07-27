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

// Every module S1 declares pure, plus S5's llm.mjs. S6 adds report.mjs,
// metrics/ and status.mjs here.
//
// llm.mjs is the reason lib/cost-tracker/usageParsers.mjs exists: the trace and
// the cost report must apply the SAME "a reported zero is not a measurement"
// rule, and importing it from usageParser.mjs would have dragged `node:fs` into
// a module the S6 reducer runs against live run directories.
const PURE_ENTRY_POINTS = ['schema.mjs', 'events.mjs', 'digest.mjs', 'llm.mjs']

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

  it('actually walked past the three entry points — a silent no-op would pass every check above', () => {
    expect(modules.size).toBeGreaterThanOrEqual(PURE_ENTRY_POINTS.length)
    const walked = [...modules.keys()].map(label)
    expect(walked).toContain('run-trace/schema.mjs')
    expect(walked).toContain('run-trace/events.mjs')
    expect(walked).toContain('run-trace/digest.mjs')
    expect(walked).toContain('run-trace/llm.mjs')
    expect(walked).toContain('cost-tracker/usageParsers.mjs')
    // The join that makes the S6 gate non-circular: events.mjs must normalize
    // attempts through the cost tracker's own module, not a private copy.
    expect(walked).toContain('cost-tracker/lifecycle.mjs')
  })
})
