import { describe, it, expect } from 'vitest'
import { reconcileScenariosWithTask } from '../lib/progress-tracking/parseTestProgress.mjs'

const TERMINAL = ['pass', 'fail', 'blocked', 'skipped', 'degraded']

describe('reconcileScenariosWithTask', () => {
  it('keeps terminal task status when parsed scenario is pending', () => {
    const parsed = [{ id: 'scenario-01', title: 'A', priority: 'P1', status: 'pending', steps: [{ action: 'do', done: false }] }]
    const taskScenarios = [{ id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_pass: 3 }]
    const out = reconcileScenariosWithTask(parsed, taskScenarios)
    expect(out.find(s => s.id === 'scenario-01').status).toBe('pass')
  })

  TERMINAL.forEach(status => {
    it(`keeps task status ${status} when parsed is pending`, () => {
      const parsed = [{ id: 'scenario-01', title: 'A', priority: 'P1', status: 'pending', steps: [] }]
      const taskScenarios = [{ id: 'scenario-01', status }]
      const out = reconcileScenariosWithTask(parsed, taskScenarios)
      expect(out.find(s => s.id === 'scenario-01').status).toBe(status)
    })
  })

  it('keeps parsed status when task entry is pending', () => {
    const parsed = [{ id: 'scenario-01', title: 'A', priority: 'P1', status: 'in_progress', steps: [] }]
    const taskScenarios = [{ id: 'scenario-01', status: 'pending' }]
    const out = reconcileScenariosWithTask(parsed, taskScenarios)
    expect(out.find(s => s.id === 'scenario-01').status).toBe('in_progress')
  })

  it('appends new scenarios from parsed when absent from task', () => {
    const parsed = [
      { id: 'scenario-01', status: 'pending', steps: [] },
      { id: 'scenario-02', status: 'pending', steps: [] },
    ]
    const taskScenarios = [{ id: 'scenario-01', status: 'pending' }]
    const out = reconcileScenariosWithTask(parsed, taskScenarios)
    expect(out.map(s => s.id)).toEqual(['scenario-01', 'scenario-02'])
  })

  it('drops task scenarios that disappeared from parsed plan', () => {
    const parsed = [{ id: 'scenario-01', status: 'pending', steps: [] }]
    const taskScenarios = [
      { id: 'scenario-01', status: 'pending' },
      { id: 'scenario-99', status: 'pass' },
    ]
    const out = reconcileScenariosWithTask(parsed, taskScenarios)
    expect(out.map(s => s.id)).toEqual(['scenario-01'])
  })
})
