import { describe, expect, it } from 'vitest'
import { indexUsageRows } from '../../lib/backfill/usageIndex.mjs'

const su = { id: 'session-usage:claude:s1', lane: 'session-usage', facts: { runtime: 'claude', sessionId: 's1', costUsd: 3, runs: [{ skill: 'rtt-verify', runDir: 'defect-verify/K-1/r1' }] } }
const rc = (runDir, skill = 'rtt-verify') => ({ id: `run-cost:claude:s1:${runDir}`, lane: 'run-cost', facts: { skill, runDir, sessionId: 's1' } })
const other = { id: 'defect:K-1', lane: 'defect', facts: {} }

describe('indexUsageRows', () => {
  it('keys session-usage rows and run-cost row lists by runtime:sessionId', () => {
    const { sessions, runCosts } = indexUsageRows([su, rc('defect-verify/K-1/r1'), rc('defect-verify/K-1/r2'), other])
    expect([...sessions.keys()]).toEqual(['claude:s1'])
    expect(runCosts.get('claude:s1').map((r) => r.facts.runDir)).toEqual(['defect-verify/K-1/r1', 'defect-verify/K-1/r2'])
  })

  it('normalizes old skill names (rtt-verify → defect-verify) without touching the input rows', () => {
    const rows = [su, rc('defect-verify/K-1/r1')]
    const { sessions, runCosts } = indexUsageRows(rows)
    expect(sessions.get('claude:s1').facts.runs[0].skill).toBe('defect-verify')
    expect(runCosts.get('claude:s1')[0].facts.skill).toBe('defect-verify')
    expect(su.facts.runs[0].skill).toBe('rtt-verify')
  })
})
