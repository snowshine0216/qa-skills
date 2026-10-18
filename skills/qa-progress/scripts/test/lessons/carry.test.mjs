import { afterEach, expect, test } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const NOW = '2026-10-16T10:00:00+08:00'

function space() {
  const base = workspace(); const knowledge = join(base.root, 'knowledge'); mkdirSync(knowledge)
  spaces.push(base)
  const write = value => { const path = join(base.root, `x-${Date.now()}-${Math.random()}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const carry = request => runQaProgressCli(['carry-lessons', '--input', write(request), '--fixture-root', base.store,
    '--knowledge-root', knowledge])
  return { ...base, knowledge, carry }
}

test('AC35 rejected lesson never publishes; accepted reviewed lesson promotes with exact joins; gap-miner refused without plan+defects', async () => {
  const s = space()
  const result = await s.carry({ now: NOW, actor: 'lesson-bot', lessons: [
    { lessonId: 'L-rej', revisionId: 'r1', digest: 'a'.repeat(64), decision: 'reject' },
    { lessonId: 'L-ok', revisionId: 'r2', digest: 'b'.repeat(64), decision: 'accept', review: 'accepted',
      article: { id: 'art-1', revision: 'ar1', digest: 'c'.repeat(64) } }],
    gapMiner: { plan: null, defectsReport: null } })
  expect(result.promotions).toEqual([expect.objectContaining({ lessonId: 'L-ok', state: 'promoted',
    article: { id: 'art-1', revision: 'ar1', digest: 'c'.repeat(64) } })])
  expect(result.rejected).toEqual([expect.objectContaining({ lessonId: 'L-rej', published: false })])
  expect(result.gapMiner).toMatchObject({ invoked: false, reason: 'plan-and-defects-report-required' })
})

test('AC36 no relevant plan stays waiting; relevant plan records applicability or reviewed nonapplication; collect rewrites no plan', async () => {
  const s = space()
  const waiting = await s.carry({ now: NOW, actor: 'lesson-bot', lessons: [
    { lessonId: 'L-ok', revisionId: 'r2', digest: 'b'.repeat(64), decision: 'accept', review: 'accepted',
      article: { id: 'art-1', revision: 'ar1', digest: 'c'.repeat(64) } }], opportunities: [] })
  expect(waiting.opportunities).toEqual([{ state: 'waiting', reason: 'no-relevant-future-plan' }])
  const applied = await s.carry({ now: NOW, actor: 'lesson-bot', lessons: [
    { lessonId: 'L-ok', revisionId: 'r2', digest: 'b'.repeat(64), decision: 'accept', review: 'accepted',
      article: { id: 'art-1', revision: 'ar1', digest: 'c'.repeat(64) } }],
    opportunities: [{ planId: 'plan-9', planRevision: 'pr1', scenarioId: 'sc-1', applicability: 'applicable' },
      { planId: 'plan-10', planRevision: 'pr2', scenarioId: 'sc-2', applicability: 'not-applicable',
        reason: 'out-of-scope for dossier export' }],
    effects: { rewritePlans: false } })
  expect(applied.opportunities).toEqual([
    expect.objectContaining({ planId: 'plan-9', state: 'recorded', applicability: 'applicable' }),
    expect.objectContaining({ planId: 'plan-10', state: 'recorded', applicability: 'not-applicable' })])
  expect(applied.effects).toMatchObject({ plansRewritten: 0 })
})

test('AC37 two required scenarios: one executed incomplete; both executed one fails => execution complete, prevention not', async () => {
  const s = space()
  const one = await s.carry({ now: NOW, actor: 'lesson-bot', stages: {
    required: [{ scenarioId: 'sc-1' }, { scenarioId: 'sc-2' }],
    executions: [{ scenarioId: 'sc-1', result: 'pass' }] } })
  expect(one.stages).toMatchObject({ execution: 'incomplete', passed: 'incomplete', prevention: 'incomplete' })
  const both = await s.carry({ now: NOW, actor: 'lesson-bot', stages: {
    required: [{ scenarioId: 'sc-1' }, { scenarioId: 'sc-2' }],
    executions: [{ scenarioId: 'sc-1', result: 'pass' }, { scenarioId: 'sc-2', result: 'fail' }] } })
  expect(both.stages).toMatchObject({ execution: 'complete', passed: 'incomplete', prevention: 'not-complete' })
  const unknown = await s.carry({ now: NOW, actor: 'lesson-bot', stages: {
    required: [{ scenarioId: 'sc-1', applicability: 'unknown' }], executions: [] } })
  expect(unknown.stages.conditionalRate).toEqual({ state: 'unavailable', reason: 'unknown-stage-applicability' })
})

test('AC38 rejected/unexecuted/failed stay in distinct stages; provisional cause and link alone never claim prevention', async () => {
  const s = space()
  const result = await s.carry({ now: NOW, actor: 'lesson-bot',
    lessons: [{ lessonId: 'L-rej', revisionId: 'r1', digest: 'a'.repeat(64), decision: 'reject' }],
    proposals: [{ proposalId: 'prop-1', state: 'unexecuted' }],
    regressions: [{ checkId: 'reg-1', result: 'fail' }],
    cause: { state: 'provisional' },
    preventionClaim: { basis: 'no-recurrence-link', linked: true } })
  expect(result.stagesVisible).toMatchObject({ rejectedLessons: 1, unexecutedProposals: 1, failedRegressions: 1 })
  expect(result.cause).toEqual({ state: 'provisional', establishedRootCause: false })
  expect(result.prevention).toEqual({ claimed: false, reason: 'link-or-no-recurrence-alone-insufficient' })
})
