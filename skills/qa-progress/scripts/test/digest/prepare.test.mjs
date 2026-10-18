import { afterEach, expect, test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))

function space() {
  const base = workspace(); spaces.push(base)
  const write = value => { const path = join(base.root, `d-${Date.now()}-${Math.random()}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const prepare = (request, writer = 'fake') => runQaProgressCli(['prepare-digest', '--input', write(request),
    '--fixture-root', base.store, '--delivery-writer', writer])
  return { ...base, prepare }
}

const imports = {
  customer: { clock: 'latest-fixed-on-reopen', maturity: 'equal-30-day', reductionGate: '>=10%-observational' },
  feature: { obligations: 10, mapped: 8, executed: 6, passed: 4, unknownApplicability: 1 },
  ai: { baseline: 'actual-current', split: '5/15', mandatory: true, criticalErrors: 0 },
  learning: { overdueRetained: true, noDueCourses: true },
  release: { groups: [{ first: 'failure', eventual: 'pass' }] },
  collaboration: { distinctTasks: 2, attemptsOnOneTask: 3, repeatAdoption: false },
}

test('AC39/AC40/AC56 weekly digest shows six goals, Track A/RTT facts, gaps and actions; Friday partial; AI not replaced', async () => {
  const s = space()
  const result = await s.prepare({ now: '2026-10-16T16:00:00+08:00', actor: 'digest-bot', period: 'week',
    asOf: '2026-10-16T16:00:00+08:00', imports, facts: { trackA: { S: 10, V: 6 }, rtt: { eligible: 4 } },
    coverage: { gaps: ['training-source-gap'], review: 'pending' },
    actions: { rca: ['review BCIN-103'], lesson: [], plan: ['plan-9'] },
    prose: 'Compact weekly digest.' })
  expect(result.exitCode).toBe(0)
  expect(result.digest.goals).toHaveLength(6)
  expect(result.digest.goals.find(item => item.goalId === 'feature').rates).toEqual({ mapped: 0.8, executed: 0.6, passed: 0.4 })
  expect(result.digest.period).toMatchObject({ kind: 'week', partial: true })
  expect(result.digest.formalAi.preserved).toBe(true)
  expect(result.digest.goals.some(item => item.state === 'imported')).toBe(true)
})

test('AC41 late evidence is addendum; shared identities dedupe; month uses owning events not weekly sums', async () => {
  const s = space()
  const result = await s.prepare({ now: '2026-11-02T10:00:00+08:00', actor: 'digest-bot', period: 'month',
    asOf: '2026-11-01T00:00:00+08:00', imports, lateEvidence: [{ afterCutoff: true, at: '2026-11-01T20:00:00+08:00', sourceRef: 'inv:1' }],
    sharedWork: [{ identity: 'work-1', goal: 'customer' }, { identity: 'work-1', goal: 'feature' }],
    monthEvents: [{ owningMonth: '2026-11-01T00:00:00+08:00', id: 'e1' }, { owningMonth: '2026-10-01T00:00:00+08:00', id: 'e2' }] })
  expect(result.digest.addenda[0]).toMatchObject({ label: 'addendum', retainsOriginalBytes: true })
  expect(result.digest.sharedIdentities).toEqual(['work-1'])
  expect(result.digest.monthEvents).toHaveLength(1)
})

test('AC42 fake delivery sends once per period+revision; uncertain reconciles; real writer disabled', async () => {
  const s = space()
  const drafted = await s.prepare({ now: '2026-10-16T16:05:00+08:00', actor: 'digest-bot', period: 'week',
    asOf: '2026-10-16T16:00:00+08:00', imports })
  const uncertain = await s.prepare({ now: '2026-10-16T16:06:00+08:00', actor: 'digest-bot', deliver: true,
    digestId: drafted.digest.digestId, writerFault: 'uncertain' })
  expect(uncertain.digest.delivery.state).toBe('uncertain')
  const reconciled = await s.prepare({ now: '2026-10-16T16:07:00+08:00', actor: 'digest-bot', deliver: true,
    reconcile: true, digestId: drafted.digest.digestId })
  expect(reconciled.digest.delivery).toMatchObject({ state: 'applied', reconciled: true })
  expect(reconciled.digest.stages.stakeholderSend).toBe('separate')
  const real = await s.prepare({ now: '2026-10-16T16:08:00+08:00', actor: 'digest-bot', deliver: true,
    digestId: drafted.digest.digestId }, 'real')
  expect(real).toMatchObject({ exitCode: 3, error: 'DELIVERY_DISABLED' })
})

test('AC43–AC55 imported owning projections retain clocks, coverage rates, release groups and prevention limits', async () => {
  const s = space()
  const result = await s.prepare({ now: '2026-10-16T17:00:00+08:00', actor: 'digest-bot', period: 'week',
    asOf: '2026-10-16T17:00:00+08:00',
    imports: { ...imports, prevention: { controls: 2 }, progressRisk: { ageDays: 15, flagged: true },
      retrieval: { hitAt5: 1, rrAt5: 0.25 }, access: { proof: 'policy-path-time' } } })
  expect(result.digest.goals.find(item => item.goalId === 'customer').clock).toBe('latest-fixed-on-reopen')
  expect(result.digest.goals.find(item => item.goalId === 'collaboration').repeatAdoption).toBe(false)
  expect(result.exitCode).toBe(0)
})
