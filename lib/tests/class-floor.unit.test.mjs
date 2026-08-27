import { describe, it, expect } from 'vitest'
import { classFloorFindings } from '../spawnBudget/classFloor.mjs'

// Fixtures, not repo files. The repo walk lives in class-floor.test.mjs; this
// file pins which spawn-family calls are node-class AND below NODE_TIMEOUT_MS.
//
// Silence is the other half of the contract. A git/bash/unknown command with a
// low timeout is not this gate's finding — those stay on the "a number exists"
// rule. An unreadable timeout is unboundedExec's job, not a below-class guess.

const SHARED = { module: 'test-support/childTimeouts.mjs', values: { NODE_TIMEOUT_MS: 20000 } }
const scan = (src, shared = SHARED) => classFloorFindings('t/x.test.mjs', src, shared)
const kinds = (src, shared = SHARED) => scan(src, shared).map((f) => f.kind)

describe('classFloorFindings — node-class bound below the floor', () => {
  it('reports spawnSync(process.execPath) with a 10000ms timeout', () => {
    const findings = scan("spawnSync(process.execPath, ['s.mjs'], { timeout: 10000 })")
    expect(findings).toHaveLength(1)
    expect(findings[0].kind).toBe('below-class')
    expect(findings[0].callee).toBe('spawnSync')
    expect(findings[0].file).toBe('t/x.test.mjs')
    expect(findings[0].line).toBe(1)
    expect(findings[0].site).toBe("spawnSync(process.execPath, ['s.mjs'], { timeout: 10000 })")
    expect(typeof findings[0].start).toBe('number')
    expect(findings[0].why).toMatch(/NODE_TIMEOUT_MS/)
    expect(findings[0].why).toMatch(/20000/)
    expect(findings[0].message).toMatch(/node-class/)
    expect(findings[0].message).toMatch(/NODE_TIMEOUT_MS \(20000\)/)
  })

  it("reports spawnResilient(process.execPath) and reads options from argument 2", () => {
    expect(kinds("spawnResilient(process.execPath, ['s.mjs'], { timeout: 10000 })")).toEqual(['below-class'])
  })

  it('reports spawnResilient even when a trailing { attempts } bag is present', () => {
    // spawnResilient(command, args, options, { attempts }) — the options object
    // is NOT the last argument. Reading the last one would miss the 10000.
    const src = "spawnResilient(process.execPath, ['s.mjs'], { timeout: 10000 }, { attempts: 3 })"
    expect(kinds(src)).toEqual(['below-class'])
  })

  it('follows a local const NODE = process.execPath', () => {
    const src = "const NODE = process.execPath\nspawnSync(NODE, ['s.mjs'], { timeout: 10000 })"
    expect(kinds(src)).toEqual(['below-class'])
  })

  it("treats the string literal 'node' as node-class", () => {
    expect(kinds("spawnSync('node', ['s.mjs'], { timeout: 10000 })")).toEqual(['below-class'])
  })
})

describe('classFloorFindings — at or above the floor, or not node-class', () => {
  it('accepts an imported NODE_TIMEOUT_MS on process.execPath', () => {
    const src = "import { NODE_TIMEOUT_MS } from '../test-support/childTimeouts.mjs'\n" +
      "spawnSync(process.execPath, ['s.mjs'], { timeout: NODE_TIMEOUT_MS })"
    expect(scan(src)).toEqual([])
  })

  it('accepts a 20000 literal on process.execPath — equal to the floor is clean', () => {
    expect(scan("spawnSync(process.execPath, ['s.mjs'], { timeout: 20000 })")).toEqual([])
  })

  it('accepts a 25000 literal on process.execPath — above the floor is clean', () => {
    expect(scan("spawnSync(process.execPath, ['s.mjs'], { timeout: 25000 })")).toEqual([])
  })

  it('does not classify git — a low timeout is still not below-class', () => {
    expect(scan("spawnSync('git', ['x'], { timeout: 4000 })")).toEqual([])
  })

  it('does not classify bash — the node floor is the only class this stage names', () => {
    expect(scan("spawnSync('bash', ['s.sh'], { timeout: 10000 })")).toEqual([])
  })

  it('does not classify an unknown command', () => {
    expect(scan("spawnSync('playwright', ['x'], { timeout: 10000 })")).toEqual([])
  })

  it('does not follow an imported identifier even when it is named NODE', () => {
    const src = "import { NODE } from './elsewhere.mjs'\nspawnSync(NODE, ['s.mjs'], { timeout: 10000 })"
    expect(scan(src)).toEqual([])
  })
})

describe('classFloorFindings — refusals, silent rather than guessed', () => {
  it('skips an unreadable timeout rather than emitting below-class', () => {
    expect(scan("spawnSync(process.execPath, ['s.mjs'], { timeout: envTimeout() })")).toEqual([])
  })

  it('skips a missing timeout — that is unboundedExec, not a class-floor miss', () => {
    expect(scan("spawnSync(process.execPath, ['s.mjs'])")).toEqual([])
  })

  it('skips when the shared floor is not supplied', () => {
    expect(scan("spawnSync(process.execPath, ['s.mjs'], { timeout: 10000 })", null)).toEqual([])
  })

  it('ignores a local declaration that shadows a family name', () => {
    const src = "const spawn = (stage) => ({ kind: 'spawn', stage })\nit('x', () => { spawn('a') })"
    expect(scan(src)).toEqual([])
  })
})
