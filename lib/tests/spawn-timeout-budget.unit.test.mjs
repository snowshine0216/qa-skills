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
      'a.test.mjs:2 — 1 spawn(s) totalling 60000ms against a 30000ms test budget',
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

  it('reports a computed timeout instead of silently counting its first identifier', () => {
    // `BASE * 4` previously matched `BASE` alone and counted a QUARTER of the budget.
    const src = `const BASE = 30000\nit('t', () => { spawnSync('bash', [x], { timeout: BASE * 4 }) })\n`
    expect(budgetInversions('a.test.mjs', src)[0]).toContain('cannot be checked')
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
      'a.test.mjs:6 — 2 spawn(s) totalling 30000ms against a 29999ms test budget',
    ])
  })

  it('keeps comment-like text inside regex literals executable', () => {
    const src = wrap(`it("regex", () => {
  expect("/").toMatch(/[/*]/)
  spawnSync("b", [x], { timeout: 60000 })
})`)
    expect(budgetInversions('a.test.mjs', src)).toEqual([
      'a.test.mjs:2 — 1 spawn(s) totalling 60000ms against a 30000ms test budget',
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
