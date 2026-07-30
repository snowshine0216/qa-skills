import { describe, it, expect } from 'vitest'
import { budgetInversions } from '../spawnTimeoutBudget.mjs'

// The repo-wide gate in spawn-timeout-budget.test.mjs is only as trustworthy as
// its parser. During #374 that parser was wrong twice in ways that a green gate
// would have hidden: it ignored `10_000` numeric separators (silently skipping a
// large slice of the repo) and it read only the trailing-argument test budget,
// so `it(name, { timeout: 70_000 }, fn)` was reported as an inversion it wasn't.
// Both directions are failures — a false negative blinds the gate, a false
// positive trains people to ignore it. These pin the parser directly.

const wrap = (body) => `import { it } from 'vitest'\n${body}\n`

describe('budgetInversions — detects genuine inversions', () => {
  it('flags a spawn budget larger than the default test budget', () => {
    const src = wrap(`it('slow', () => { spawnSync('bash', [x], { timeout: 60000 }) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([
      'a.test.mjs:2 — 1 spawn(s) totalling 60000ms against a 35000ms test budget (needs >= 65000ms)',
    ])
  })

  it('sums multiple spawns in one test — the AC-D-2 shape', () => {
    const src = wrap(
      `it('three', () => {
        spawnSync('bash', [x], { timeout: 30000 })
        spawnSync('bash', [x], { timeout: 30000 })
        spawnSync('bash', [x], { timeout: 30000 })
      })`,
    )
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('3 spawn(s) totalling 90000ms')
  })
})

describe('budgetInversions — accepts sound budgets', () => {
  it('passes when the spawn sum fits the default budget', () => {
    const src = wrap(`it('ok', () => { spawnSync('bash', [x], { timeout: 10000 }) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('honours a trailing-argument test budget', () => {
    const src = wrap(`it('ok', () => { spawnSync('bash', [x], { timeout: 60000 }) }, 90000)`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('honours an options-object test budget — the form that caused a false positive', () => {
    const src = wrap(`it('ok', { timeout: 70000 }, () => { spawnSync('bash', [x], { timeout: 60000 }) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('does not count an options-object timeout as a spawn timeout', () => {
    // The 70000 here is the TEST budget; only the 10000 is a spawn budget.
    const src = wrap(`it('ok', { timeout: 70000 }, () => { spawnSync('bash', [x], { timeout: 10000 }) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('ignores a `timeout:` that is not inside a spawn call', () => {
    const src = wrap(`it('ok', () => { const cfg = { timeout: 999999 }; use(cfg) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })
})

describe('budgetInversions — numeric forms', () => {
  it('reads separator literals in spawn timeouts — the silent-skip bug', () => {
    const src = wrap(`it('sep', () => { spawnSync('bash', [x], { timeout: 60_000 }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 60000ms')
  })

  it('reads separator literals in the test budget too', () => {
    const src = wrap(`it('sep', { timeout: 90_000 }, () => { spawnSync('bash', [x], { timeout: 60_000 }) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('resolves a module-level numeric const used as a spawn timeout', () => {
    const src = `const SPAWN_TIMEOUT_MS = 10000\nit('c', () => { spawnSync('bash', [x], { timeout: SPAWN_TIMEOUT_MS }) })\n`
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('flags an inversion expressed through a const', () => {
    const src = `const SPAWN_TIMEOUT_MS = 50000\nit('c', () => { spawnSync('bash', [x], { timeout: SPAWN_TIMEOUT_MS }) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 50000ms')
  })

  it('reports an unresolvable timeout rather than silently skipping it', () => {
    const src = wrap(`it('dyn', () => { spawnSync('bash', [x], { timeout: computed }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('cannot be checked')
  })
})

describe('budgetInversions — scope', () => {
  it('returns nothing for a test that spawns nothing', () => {
    expect(budgetInversions('a.test.mjs', wrap(`it('pure', () => { expect(1).toBe(1) })`))).toEqual([])
  })

  it('covers execFileSync as well as spawnSync', () => {
    const src = wrap(`it('efs', () => { execFileSync('git', [x], { timeout: 45000 }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 45000ms')
  })
})

describe('budgetInversions — retrying helpers multiply the worst case', () => {
  it('counts a spawnResilient call as attempts x timeout', () => {
    // 2 attempts x 20000ms = 40000ms, which does NOT fit the default 30000ms.
    const src = wrap(`it('retry', () => { spawnResilient('bash', [x], { timeout: 20000 }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 40000ms')
  })

  it('passes when the budget accounts for the retries', () => {
    const src = wrap(`it('retry', () => { spawnResilient('bash', [x], { timeout: 20000 }) }, 50000)`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('does not multiply a plain spawnSync', () => {
    const src = wrap(`it('plain', () => { spawnSync('bash', [x], { timeout: 20000 }) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })
})

describe('budgetInversions — fail-open holes found in pre-landing review', () => {
  it('does not let a paren inside a string literal truncate the argument span', () => {
    // The ')' in 'echo )' previously closed the span early, hiding the 300s timeout.
    const src = wrap(`it('t', () => { spawnSync('bash', ['-c', 'echo )'], { timeout: 300000 }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 300000ms')
  })

  it('evaluates a computed timeout instead of counting only its first identifier', () => {
    // `BASE * 4` previously matched `BASE` alone and counted a QUARTER of the budget.
    const src = `const BASE = 30000\nit('t', () => { spawnSync('bash', [x], { timeout: BASE * 4 }) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 120000ms')
  })

  it('reports a shorthand `{ timeout }` property rather than missing it entirely', () => {
    const src = wrap(`it('t', () => { spawnSync('bash', [x], { timeout }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('cannot be checked')
  })

  it('ignores it() blocks that appear inside string and template literals', () => {
    // This gate's own unit-test fixtures are exactly this shape; treating them as
    // real tests floods the gate with noise until nobody reads it.
    const src = [
      "const fixture = `it('inner', () => { spawnSync('bash', [x], { timeout: 90000 }) })`",
      "const other = \"it('q', () => { spawnSync('sh', [y], { timeout: 90000 }) })\"",
      'export { fixture, other }',
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('still finds a real inversion in a file that also contains quoted fixtures', () => {
    const src = [
      "const fixture = `it('inner', () => { spawnSync('bash', [x], { timeout: 90000 }) })`",
      "it('real', () => { spawnSync('bash', [x], { timeout: 60000 }) })",
    ].join('\n')
    const found = budgetInversions('a.test.mjs', src)
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('a.test.mjs:2')
    expect(found[0]).toContain('totalling 60000ms')
  })
})

describe('budgetInversions — comments are not code', () => {
  it('does not merge adjacent test bodies when a line comment contains an apostrophe', () => {
    const src = wrap(`it("first", () => {
  spawnSync("b", [x], { timeout: 15000 })
  // Preserve v1's snapshot for comparison.
})
it("second", () => {
  spawnSync("b", [x], { timeout: 15000 })
  spawnSync("b", [x], { timeout: 15000 })
  // Runner's result stays within this test body.
}, 29999)`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([
      'a.test.mjs:6 — 2 spawn(s) totalling 30000ms against a 29999ms test budget (needs >= 35000ms)',
    ])
  })

  it('keeps comment-like text inside regex literals executable', () => {
    const src = wrap(`it("regex", () => {
  expect("/").toMatch(/[/*]/)
  spawnSync("b", [x], { timeout: 60000 })
})`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([
      'a.test.mjs:2 — 1 spawn(s) totalling 60000ms against a 35000ms test budget (needs >= 65000ms)',
    ])
  })

  it('ignores a spawn call inside a line comment', () => {
    const src = wrap(`it('t', () => {\n  // spawnSync('b', [x], { timeout: 900000 })\n  expect(1).toBe(1)\n})`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('ignores a spawn call inside a block comment', () => {
    const src = wrap(`it('t', () => { /* spawnSync('b', [x], { timeout: 900000 }) */ expect(1).toBe(1) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('still reports a real spawn in a test that also has comments', () => {
    const src = wrap(`it('t', () => {\n  // a note about spawnSync\n  spawnSync('b', [x], { timeout: 90000 })\n})`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 90000ms')
  })
})

// ---------------------------------------------------------------------------
// Everything below pins the limits the gate USED to have. It was green for the
// entire time 16 real inversions existed in its own verify scope, and the
// mechanism was never the limit the previous handoff blamed: it was spawns
// reached through a HELPER. See docs/handoffs/2026-07-29-spawn-budget-inversions.md.
// ---------------------------------------------------------------------------

describe('budgetInversions — headroom, not a bare inequality', () => {
  it('flags a test whose spawn sum exactly equals its budget', () => {
    // runStageDispatchPreflight's real shape: 1 x MAX_ATTEMPTS x 15000 = 30000
    // against the 30000 default. `sum <= budget` calls that compliant while
    // leaving the test ZERO budget for its own setup — and setup() there writes
    // several fixture files before the spawn starts. Two of its four tests
    // failed at 30006ms under 6x load.
    const src = wrap(`it('exact', () => { spawnResilient('bash', [x], { timeout: 15000 }) }, 30000)`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('against a 30000ms test budget (needs >= 35000ms)')
  })

  it('accepts a budget that clears the sum by exactly the headroom', () => {
    const src = wrap(`it('ok', () => { spawnResilient('bash', [x], { timeout: 15000 }) }, 35000)`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('rejects a budget one millisecond short of the headroom', () => {
    const src = wrap(`it('short', () => { spawnResilient('bash', [x], { timeout: 15000 }) }, 34999)`)
    expect(budgetInversions('a.test.mjs', src)).toHaveLength(1)
  })
})

describe('budgetInversions — it.each call form (the old limit list claimed this worked; it did not)', () => {
  it('scans the spec body of it.each([...])(name, fn) — the markCheckCli blind spot', () => {
    // In this call form the outer call's callee is itself a CallExpression, so a
    // block that stops at the FIRST closing paren captures only the table. Three
    // specs in markCheckCli.test.mjs went 60000-against-30000 this way and only a
    // 6x load run caught them.
    const src = wrap(`it.each([1, 2])('case %s', (n) => { spawnResilient('bash', [n], { timeout: 30000 }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 60000ms')
  })

  it('reads the trailing-argument budget of an it.each spec', () => {
    const src = wrap(`it.each([1, 2])('case %s', (n) => { spawnSync('bash', [n], { timeout: 30000 }) }, 90000)`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('reads the options-object budget of an it.each spec', () => {
    const src = wrap(
      `it.each([1, 2])('case %s', { timeout: 90000 }, (n) => { spawnSync('bash', [n], { timeout: 30000 }) })`,
    )
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('does not read a `timeout` column of the it.each table as a spawn timeout', () => {
    const src = wrap(`it.each([{ timeout: 999999 }])('case', (c) => { expect(c).toBeTruthy() })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })
})

describe('budgetInversions — spawns reached through a helper (the dominant miss)', () => {
  it('credits a module-level helper the test calls', () => {
    const src = `const run = (a) => spawnResilient('bash', a, { timeout: 20000 })\nit('t', () => { run([x]) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('1 spawn(s) totalling 40000ms')
  })

  it('counts every call to that helper, not just its existence', () => {
    const src = `const run = (a) => spawnSync('bash', a, { timeout: 12000 })\nit('t', () => { run([x]); run([y]); run([z]) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 36000ms')
  })

  it('credits a describe-scoped function declaration — the runStageRetry shape', () => {
    const src = [
      "describe('outer', () => {",
      '  function markDispatched(a) {',
      "    return spawnResilient(NODE, a, { timeout: 20000 })",
      '  }',
      "  it('t', () => { markDispatched([x]) })",
      '})',
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('1 spawn(s) totalling 40000ms')
  })

  it('does not credit a describe-scoped helper to a test in a sibling describe', () => {
    const src = [
      "describe('a', () => {",
      "  function run(a) { return spawnSync(NODE, a, { timeout: 60000 }) }",
      "  it('inside', () => { run([x]) }, 70000)",
      '})',
      "describe('b', () => {",
      "  it('outside', () => { run([x]) })",
      '})',
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('follows a helper that calls another helper', () => {
    const src = [
      "const one = (a) => spawnSync('bash', a, { timeout: 20000 })",
      'const both = (a) => { one(a); one(a) }',
      "it('t', () => { both([x]) })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('2 spawn(s) totalling 40000ms')
  })

  it('terminates on mutually recursive helpers instead of hanging', () => {
    const src = [
      "const a = (n) => { if (n) b(n - 1); spawnSync('bash', [n], { timeout: 40000 }) }",
      'const b = (n) => { a(n) }',
      "it('t', () => { a(2) })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toHaveLength(1)
  })

  it('does not double-count a helper defined inside the very test body that calls it', () => {
    // Counting the definition lexically AND the call site charges twice, which
    // would be a FALSE POSITIVE — the one direction this gate has never had.
    const src = wrap(`it('t', () => {
      const run = (a) => spawnSync('bash', a, { timeout: 40000 })
      run([x])
    })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('1 spawn(s) totalling 40000ms')
  })

  it('credits an inline anonymous callback that spawns — once; array-method iteration is not counted', () => {
    // Documented under-count: `.forEach` over a 2-element literal runs the spawn
    // twice. Only `for`/`while`/`do` carry an iteration count here. No such site
    // exists in the tree today; the fixture pins the behaviour so it is a known
    // limit rather than a surprise.
    const src = wrap(`it('t', () => { [1, 2].forEach(() => { spawnSync('bash', [x], { timeout: 40000 }) }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('1 spawn(s) totalling 40000ms')
  })
})

describe('budgetInversions — hoisted options objects', () => {
  it('follows an options object hoisted inside the test body — the dispatchBatch shape', () => {
    const src = wrap(`it('t', () => {
      const opts = { cwd: d, encoding: 'utf8', timeout: 15000 }
      spawnResilient(NODE, [a], opts)
      spawnResilient(NODE, [b], opts)
    })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 60000ms')
  })

  it('follows a module-level options object', () => {
    const src = `const OPTS = { encoding: 'utf8', timeout: 45000 }\nit('t', () => { spawnSync('bash', [x], OPTS) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 45000ms')
  })

  it('resolves a named const referenced from inside a hoisted options object', () => {
    const src = [
      'const SPAWN_TIMEOUT_MS = 15000',
      'const OPTS = { timeout: SPAWN_TIMEOUT_MS }',
      "it('t', () => { spawnSync('bash', [x], OPTS) }, 20001)",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('treats a resolved options object with no timeout as unbounded, not as an inversion', () => {
    // An ABSENT timeout is UNBOUNDED-SPAWN territory. This gate checks declared budgets
    // against each other; inventing one here would be a guess dressed as a finding.
    const src = wrap(`it('t', () => { const opts = { encoding: 'utf8' }; spawnSync('bash', [x], opts) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('reports an options identifier it cannot resolve rather than reading it as unbounded', () => {
    const src = `const run = (a, o) => spawnSync('bash', a, o)\nit('t', () => { run([x], { timeout: 60000 }) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('cannot be checked')
  })
})

describe('budgetInversions — hooks have their own budget (the limit that was not even listed)', () => {
  it('flags a beforeAll whose spawns outlive hookTimeout — the bcin8194Compat shape', () => {
    // 240000-against-30000 in the real file, pre-existing, and invisible to a gate
    // that models `it()` bodies only.
    const src = "beforeAll(() => {\n  spawnResilient(NODE, [a], { timeout: 60000 })\n})\n"
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('120000ms against a 30000ms beforeAll hook budget')
  })

  it('reads a hook trailing-argument timeout', () => {
    const src = 'beforeEach(() => { spawnSync(NODE, [a], { timeout: 60000 }) }, 80000)\n'
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('credits a helper called from a hook', () => {
    const src = [
      "const seed = (d) => spawnSync(NODE, [d], { timeout: 20000 })",
      'beforeEach(() => { seed(d); seed(d) })',
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('beforeEach hook budget')
  })

  it('does not charge a hook spawn to the tests in the same file', () => {
    // vitest times hooks against hookTimeout and bodies against testTimeout.
    // Summing the two would invent an inversion the runner does not have.
    const src = [
      'beforeEach(() => { spawnSync(NODE, [a], { timeout: 20000 }) })',
      "it('t', () => { spawnSync(NODE, [b], { timeout: 20000 }) })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('covers afterEach and afterAll too', () => {
    const src = 'afterAll(() => { spawnSync(NODE, [a], { timeout: 60000 }) })\n'
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('afterAll hook budget')
  })
})

describe('budgetInversions — loops (the trap that cost a full wrong pass)', () => {
  it('multiplies by a literal for-loop bound — the runStageRetry 7-spawn shape', () => {
    // Source reads as 3 spawn sites and EXECUTES 7. Counting the body once is the
    // silent under-count that let all 16 inversions through.
    const src = [
      "const emit = (d) => spawnResilient(NODE, [d], { timeout: 15000 })",
      "const mark = (d) => spawnResilient(NODE, [d], { timeout: 15000 })",
      "it('seven', () => {",
      '  for (let i = 0; i < 3; i++) { emit(d); mark(d) }',
      '  emit(d)',
      '}, 100000)',
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 210000ms')
  })

  it('multiplies by the element count of a literal for-of array', () => {
    const src = wrap(`it('t', () => { for (const n of [1, 2, 3]) { spawnSync('bash', [n], { timeout: 12000 }) } })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 36000ms')
  })

  it('reports a loop it cannot count rather than silently counting the body once', () => {
    const src = wrap(`it('t', () => { for (const n of Object.keys(m)) { spawnSync('bash', [n], { timeout: 12000 }) } })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('cannot be checked')
  })

  it('ignores an uncountable loop that reaches no spawn', () => {
    const src = wrap(`it('t', () => { for (const n of Object.keys(m)) { expect(n).toBeTruthy() } })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('does not treat a loop-GENERATED it() as a loop-multiplied test', () => {
    // 43 separate one-spawn tests share ONE source line in mainGuardSymlink.test.mjs.
    // A per-line tally merged them into a fictional 43-spawn test and produced 5
    // false positives before it was caught.
    const src = [
      'for (const name of CASES) {',
      '  it(`case ${name}`, () => { spawnResilient(NODE, [name], { timeout: 12000 }) })',
      '}',
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })
})

describe('budgetInversions — the whole spawn family', () => {
  it('covers the bare async spawn() — the site a `spawnSync|spawnResilient|exec*` grep never opened', () => {
    const src = wrap(`it('t', () => { spawn(NODE, [x], { timeout: 60000 }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 60000ms')
  })

  it('does not read spawnSync as a bare spawn and double-charge it', () => {
    const src = wrap(`it('t', () => { spawnSync(NODE, [x], { timeout: 20000 }) })`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })
})

describe('budgetInversions — a declaration is still a declaration with a comment on it', () => {
  it('resolves a const carrying a trailing line comment', () => {
    // The old anchor was `\s*$`, so `const X = 60000 // why` was UNRESOLVABLE and
    // the gate quietly fell back to the 30000 default.
    const src = `const SPAWN_MS = 60000 // measured under 6x load\nit('t', () => { spawnSync('b', [x], { timeout: SPAWN_MS }) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 60000ms')
  })

  it('resolves a const carrying a semicolon', () => {
    const src = `const SPAWN_MS = 10000;\nit('t', () => { spawnSync('b', [x], { timeout: SPAWN_MS }) })\n`
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('reports an unresolvable TEST budget instead of falling back to the default', () => {
    const src = wrap(`it('t', { timeout: BUDGET }, () => { spawnSync('b', [x], { timeout: 10000 }) })`)
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('cannot be checked')
  })

  it('evaluates a computed TEST budget rather than reading only its first identifier', () => {
    // 44 specs in this repo declare their budget as `PER_SPAWN_TIMEOUT * 2`. The
    // reported budget must be 60000, not the 30000 a first-identifier read gives.
    const src = `const ONE = 30000\nit('t', { timeout: ONE * 2 }, () => { spawnSync('b', [x], { timeout: 60000 }) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('against a 60000ms test budget')
  })

  it('resolves a const derived from other consts', () => {
    // Eight whole files declare their budget as `PER_SPAWN * 2 + HEADROOM`. Reading
    // only literal consts reported every one of them as uncheckable.
    const src = [
      'const PER_SPAWN = 10000',
      'const HEADROOM = 5000',
      'const TWO_SPAWN_BUDGET_MS = PER_SPAWN * 2 + HEADROOM',
      "it('t', () => { spawnSync('b', [x], { timeout: PER_SPAWN }) }, TWO_SPAWN_BUDGET_MS)",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('reports a derived const whose own inputs are unresolvable', () => {
    const src = [
      'const DERIVED = UNKNOWN * 2',
      "it('t', () => { spawnSync('b', [x], { timeout: 60000 }) }, DERIVED)",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('cannot be checked')
  })

  it('resolves a helper parameter from the value the call site passes', () => {
    const src = [
      'const run = (args, timeoutMs = 15000) => spawnSync(NODE, args, { timeout: timeoutMs })',
      "it('default', () => { run([x]) })",
      "it('override', () => { run([x], 60000) })",
    ].join('\n')
    const found = budgetInversions('a.test.mjs', src)
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('a.test.mjs:3')
    expect(found[0]).toContain('totalling 60000ms')
  })

  it('still reports a helper parameter no call site pins to a number', () => {
    const src = [
      'const run = (args, timeoutMs) => spawnSync(NODE, args, { timeout: timeoutMs })',
      "it('t', () => { run([x], chosen) })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('cannot be checked')
  })
})

describe('budgetInversions — promisified exec aliases', () => {
  it('counts `const execFileP = promisify(execFile)` as a child process', () => {
    // 33 calls across five lib/strategy-test files reach git this way, all of them
    // inside a beforeEach. Bounding them without teaching the gate the alias buys
    // real protection and NO checkable arithmetic — the next edit re-inverts it
    // silently, which is the exact failure mode this gate exists to stop.
    const src = [
      "const execFileP = promisify(execFile)",
      "beforeEach(async () => { await execFileP('git', ['init'], { timeout: 60000 }) })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('60000ms against a 30000ms beforeEach hook budget')
  })

  it('counts a util.promisify member call the same way', () => {
    const src = [
      "const execP = util.promisify(execFile)",
      "it('t', () => { execP('git', ['x'], { timeout: 60000 }) })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 60000ms')
  })

  it('sums an alias called several times inside one hook', () => {
    const src = [
      'const run = promisify(execFile)',
      "beforeEach(async () => {",
      "  await run('git', ['init'], { timeout: 9000 })",
      "  await run('git', ['add'], { timeout: 9000 })",
      "  await run('git', ['commit'], { timeout: 9000 })",
      '})',
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('3 spawn(s) totalling 27000ms')
  })

  it('does not treat a promisified NON-exec function as a child process', () => {
    const src = [
      'const sleep = promisify(setTimeout)',
      "it('t', () => { sleep(1000, { timeout: 99999 }) })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })
})

describe('budgetInversions — a local definition shadows the spawn family', () => {
  it('does not charge a local helper that merely shares a spawn name', () => {
    // finalReportDispatch.test.mjs really does this: `const spawn = (stage) => ({...})`
    // is a pure event factory, and reading it as child_process.spawn would invent a
    // finding out of nothing. JS scoping already says the local declaration wins.
    const src = [
      "const spawn = (stage) => ({ kind: 'spawn', stage, timeout: 999999 })",
      "it('t', () => { expect(spawn('a', { timeout: 999999 })).toBeTruthy() })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)).toEqual([])
  })

  it('still credits a local wrapper that really does spawn', () => {
    const src = [
      "const spawnSync = (a) => realSpawn(a)",
      "const realSpawn = (a) => execFileSync('git', a, { timeout: 60000 })",
      "it('t', () => { spawnSync(['x']) })",
    ].join('\n')
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('totalling 60000ms')
  })
})

// ---------------------------------------------------------------------------
// A measured bound imported from ONE shared module.
//
// Until now every bound had to be RESTATED in the file that used it, because an
// imported name resolved to `unresolved` and took the whole body out of coverage.
// That is affordable for the nine files of the lib/+test-support pass and it is
// not affordable for the seventy of the skills/+bin pass: seventy copies of one
// number, each with its own copy of the derivation comment, and the next
// measurement has to find and edit all of them.
//
// The gate stays PURE. It performs no import and reads no second file: the
// caller resolves the shared module once at the I/O edge and hands the values
// in. What the gate does here is decide WHICH of those values this file is
// entitled to — only names it actually imports, only from that exact module.
// ---------------------------------------------------------------------------

const SHARED_MODULE = 'test-support/childTimeouts.mjs'
const shared = { module: SHARED_MODULE, values: { BASH_TIMEOUT_MS: 30000, GIT_TIMEOUT_MS: 4000 } }

// A real in-tree importer's depth, so the specifier under test is the one that
// will actually be written: four levels up out of scripts/test/.
const importer = 'skills/defects-analysis/scripts/test/phase1.test.mjs'
const upToShared = '../../../../test-support/childTimeouts.mjs'

describe('budgetInversions — a numeric const imported from the shared bounds module', () => {
  it('resolves the imported bound instead of reporting it uncheckable', () => {
    const src = [
      `import { BASH_TIMEOUT_MS } from '${upToShared}'`,
      "it('t', () => {",
      "  spawnSync('bash', [x], { timeout: BASH_TIMEOUT_MS })",
      "  spawnSync('bash', [x], { timeout: BASH_TIMEOUT_MS })",
      '})',
    ].join('\n')
    expect(budgetInversions(importer, src, shared)[0]).toContain(
      '2 spawn(s) totalling 60000ms against a 35000ms test budget (needs >= 65000ms)',
    )
  })

  // An EMPTY result is the strong assertion here, not a weak one: an unresolved
  // bound does not go quiet, it reports "cannot be checked". So `[]` proves both
  // that the import resolved and that the arithmetic held.
  it('accepts a sound budget written in terms of the imported bound', () => {
    const src = [
      `import { GIT_TIMEOUT_MS } from '${upToShared}'`,
      "it('t', () => { spawnSync('git', ['init'], { timeout: GIT_TIMEOUT_MS }) })",
    ].join('\n')
    expect(budgetInversions(importer, src, shared)).toEqual([])
  })

  it('resolves arithmetic over an imported bound, so a budget can state what it IS', () => {
    const src = [
      `import { BASH_TIMEOUT_MS } from '${upToShared}'`,
      'const TWO_BASH_BUDGET_MS = BASH_TIMEOUT_MS * 2 + 5000',
      "it('t', () => {",
      "  spawnSync('bash', [x], { timeout: BASH_TIMEOUT_MS })",
      "  spawnSync('bash', [x], { timeout: BASH_TIMEOUT_MS })",
      '}, TWO_BASH_BUDGET_MS)',
    ].join('\n')
    expect(budgetInversions(importer, src, shared)).toEqual([])
  })

  it('sums several imported bounds of different classes', () => {
    const src = [
      `import { BASH_TIMEOUT_MS, GIT_TIMEOUT_MS } from '${upToShared}'`,
      "it('t', () => {",
      "  spawnSync('chmod', [x], { timeout: GIT_TIMEOUT_MS })",
      "  spawnSync('bash', [x], { timeout: BASH_TIMEOUT_MS })",
      '})',
    ].join('\n')
    expect(budgetInversions(importer, src, shared)[0]).toContain('2 spawn(s) totalling 34000ms')
  })
})

describe('budgetInversions — what the shared-bounds resolution deliberately refuses', () => {
  it('leaves a name imported from a DIFFERENT module unresolved', () => {
    // The whole risk of this feature is a name that merely LOOKS like the shared
    // bound resolving to the shared bound's value. Someone else's
    // BASH_TIMEOUT_MS is a different number and must stay uncheckable.
    const src = [
      "import { BASH_TIMEOUT_MS } from './localConstants.mjs'",
      "it('t', () => { spawnSync('bash', [x], { timeout: BASH_TIMEOUT_MS }) })",
    ].join('\n')
    expect(budgetInversions(importer, src, shared)[0]).toContain('cannot be checked')
  })

  it('leaves a name the shared module does not export unresolved', () => {
    const src = [
      `import { PERL_TIMEOUT_MS } from '${upToShared}'`,
      "it('t', () => { spawnSync('perl', [x], { timeout: PERL_TIMEOUT_MS }) })",
    ].join('\n')
    expect(budgetInversions(importer, src, shared)[0]).toContain('cannot be checked')
  })

  it('does not resolve a namespace or default import, only a named one', () => {
    // `bounds.BASH_TIMEOUT_MS` is a MemberExpression, which this gate does not
    // model anywhere else either. Resolving the namespace BINDING to a number
    // would be worse than not resolving it.
    const src = [
      `import * as bounds from '${upToShared}'`,
      "it('t', () => { spawnSync('bash', [x], { timeout: bounds }) })",
    ].join('\n')
    expect(budgetInversions(importer, src, shared)[0]).toContain('cannot be checked')
  })

  it('ignores a non-integer value supplied by the caller', () => {
    // Guards the I/O edge: a shared module that grows a string or NaN export must
    // not turn into a silently miscomputed budget.
    const src = [
      `import { LABEL } from '${upToShared}'`,
      "it('t', () => { spawnSync('bash', [x], { timeout: LABEL }) })",
    ].join('\n')
    const withJunk = { module: SHARED_MODULE, values: { LABEL: 'thirty seconds' } }
    expect(budgetInversions(importer, src, withJunk)[0]).toContain('cannot be checked')
  })

  it('resolves nothing when the caller supplies no shared values at all', () => {
    // The two-argument call must behave exactly as it did before this feature.
    const src = [
      `import { BASH_TIMEOUT_MS } from '${upToShared}'`,
      "it('t', () => { spawnSync('bash', [x], { timeout: BASH_TIMEOUT_MS }) })",
    ].join('\n')
    expect(budgetInversions(importer, src)[0]).toContain('cannot be checked')
  })
})

describe('budgetInversions — a local declaration still shadows an imported bound', () => {
  it('prefers the local value, exactly as JS scoping does', () => {
    // A file that imports the class bound and then overrides it for one heavy
    // site is the expected shape of a per-site exception. If the import won, the
    // gate would compute the arithmetic of code that is not running.
    const src = [
      `import { GIT_TIMEOUT_MS } from '${upToShared}'`,
      "describe('d', () => {",
      '  const GIT_TIMEOUT_MS = 60000',
      "  it('t', () => { spawnSync('git', [x], { timeout: GIT_TIMEOUT_MS }) })",
      '})',
    ].join('\n')
    expect(budgetInversions(importer, src, shared)[0]).toContain('totalling 60000ms')
  })

  it('calls a name that is imported AND derived locally ambiguous rather than picking one', () => {
    // A local LITERAL shadow is resolvable — the literal is simply the value. A
    // local DERIVED shadow is not, because resolving the arithmetic would need the
    // block scoping this gate does not model (the CONSTANT-SCOPE limit). Loud is
    // the correct answer; silently preferring either side is how a gate lies.
    const src = [
      `import { GIT_TIMEOUT_MS } from '${upToShared}'`,
      "describe('d', () => {",
      '  const GIT_TIMEOUT_MS = OTHER * 2',
      "  it('t', () => { spawnSync('git', [x], { timeout: GIT_TIMEOUT_MS }) })",
      '})',
    ].join('\n')
    expect(budgetInversions(importer, src, shared)[0]).toContain('declared more than once with different values')
  })
})
