import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { selectNextUnblockedScenario } from '../lib/scenarioRunner.mjs'
import { parseMatrix, scenariosFromMatrix } from '../lib/subObjectV1.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const model = () => parseMatrix(JSON.parse(readFileSync(join(HERE, 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8')))

describe('selectNextUnblockedScenario (chapter-gate)', () => {
  it('returns a chapter-1 scenario first, never a chapter-2 one, until ch1 all-pass', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const taskScenarios = scenarios.map(s => ({ id: s.id, status: 'pending' }))
    const next = selectNextUnblockedScenario(scenarios, taskScenarios, m)
    expect(next.chapter).toBe(1)
  })
  it('unblocks chapter 2 once every chapter-1 scenario passes', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const taskScenarios = scenarios.map(s => ({
      id: s.id,
      status: s.chapter === 1 ? 'pass' : 'pending',
    }))
    const next = selectNextUnblockedScenario(scenarios, taskScenarios, m)
    expect(next.chapter).toBe(2)
  })
  it('returns null when nothing is pending', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const taskScenarios = scenarios.map(s => ({ id: s.id, status: 'pass' }))
    expect(selectNextUnblockedScenario(scenarios, taskScenarios, m)).toBeNull()
  })
})
