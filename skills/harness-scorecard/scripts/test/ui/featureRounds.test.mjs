// New feature test → Cost by feature → round (SPEC-plan-run-metrics M5). Pure: task-metric rows in, features with
// their rounds and totals out. Unknown stays null: one unavailable round makes the feature USD null, never 0.
import { describe, expect, it } from 'vitest'
import { featureRounds } from '../../lib/ui/featureRounds.mjs'
import { TOTAL_KEYS } from '../../lib/ui/featureRoundTotals.mjs'

const source = { kind: 'taskmetrics', ref: 't', hash: null, readAt: '2026-11-26T00:00:00Z' }
const step = (name, group, usd, { tokens = 100, ai = 10, machine = null } = {}) => ({
  name, group, phase: null, status: 'ok', llm_cost_usd: usd, tokens, ai_seconds: ai, wall_seconds: ai, machine_seconds: machine,
})
const PLAN_STEPS = [step('sources', 'agent', 3), step('model-run', 'tla', 0.5, { machine: 37 }), step('pbt', 'pbt', 0.25, { machine: 598 }), step('owner-review', 'gate', 0, { tokens: 0, ai: 0 })]
const RUN_STEPS = [step('coordinator', 'agent', 4, { tokens: 400, ai: 40 }), step('lane-1', 'lane', 2, { tokens: 200, ai: 20 })]

const record = (id, { skill = 'qa-test-plan', taskType = 'plan_round', date = '2026-11-26', context = {}, ...facts } = {}) => ({
  id: `task-metric:${skill}:${id}`, lane: 'task-metric', date, project: null, view: null, job: null, model: 'm', source,
  facts: {
    skill, taskType, pipeline: 'unknown', platformVersion: null, roundId: null, runId: null, attempt: 1,
    attempts: [{ n: 1, kind: 'agent', outcome: 'ok', model: 'm', elapsed_seconds: 60, llm_cost_usd: facts.costUsd ?? null }],
    costUsd: null, costSource: 'transcript', elapsedSeconds: 60, humanMinutes: 0, agentVerdict: 'skeleton', referenceVerdict: null,
    decision: null, harnessVersion: '0.2.0', jiraKey: null, gateWallSeconds: 0, steps: null, context: { unstamped_activity: 0, ...context }, ...facts,
  },
  corrections: [], verdictOverride: null,
})
const plan = (folder, n, extra = {}) => record(`plan_round:${folder}:r${n}`, {
  runId: folder, roundId: `${folder.match(/^[A-Z]+-\d+/)?.[0] ?? folder}@plan-r${n}`, costUsd: 3.75, steps: PLAN_STEPS,
  humanMinutes: 5, gateWallSeconds: 600, elapsedSeconds: 1000, context: { folder, unstamped_activity: 0 }, ...extra,
})
const run = (runId, key, extra = {}) => record(`test_run:${runId}`, {
  skill: 'qa-test-run', taskType: 'test_run', runId, roundId: `${key}@run-${runId}`, jiraKey: key, costUsd: 6, steps: RUN_STEPS,
  humanMinutes: 2, gateWallSeconds: 30, elapsedSeconds: 2000, agentVerdict: 'finished', ...extra,
})
// A qa-test-explore run (X7b): the coordinator agent step and the Bombadil machine step (group machine, not pbt).
const EXPLORE_STEPS = [step('coordinator', 'agent', 2.5, { tokens: 250, ai: 25 }), step('bombadil', 'machine', 0, { tokens: 0, ai: null, machine: 3324 })]
const explore = (runId, key, extra = {}) => record(`explore_run:${runId}`, {
  skill: 'qa-test-explore', taskType: 'explore_run', runId, roundId: `${key}@explore-${runId}`, jiraKey: key, costUsd: 2.5, steps: EXPLORE_STEPS,
  humanMinutes: 6, gateWallSeconds: null, elapsedSeconds: 900, agentVerdict: 'ok', context: { jira_key: key, unstamped_activity: 0 }, ...extra,
})
const options = { filter: {} }
const featureOf = (view, key) => view.features.find((f) => f.key === key)

describe('featureRounds: grouping by feature key', () => {
  it('variant folders roll up under their Jira key; the folders list is distinct', () => {
    const rows = [plan('BCIN-6386-formal', 1), plan('BCIN-6386', 1), plan('BCIN-6386-formal', 2), plan('BCIN-1140-android', 1)]
    const view = featureRounds(rows, options)
    expect(view.features.map((f) => f.key)).toEqual(['BCIN-6386', 'BCIN-1140'])
    expect(featureOf(view, 'BCIN-6386').folders).toEqual(['BCIN-6386', 'BCIN-6386-formal'])
    expect(featureOf(view, 'BCIN-1140').folders).toEqual(['BCIN-1140-android'])
  })

  it('facts.jiraKey wins over the folder; a record with no key anywhere is the no-feature row, last', () => {
    const surface = plan('surface-pbt', 1, { roundId: 'surface@plan-r1', costUsd: 100 })
    const rows = [surface, run('20261118-0952', 'BCIN-9'), plan('BCIN-6386-formal', 1, { jiraKey: 'BCIN-7' })]
    const view = featureRounds(rows, options)
    expect(view.features.map((f) => f.key)).toEqual(['BCIN-9', 'BCIN-7', null])
    expect(featureOf(view, null).rounds.map((r) => r.folder)).toEqual(['surface-pbt'])
  })

  it('only qa-test-plan, qa-test-run and qa-wdio-author task-metric rows, inside the page filter', () => {
    const other = record('x', { skill: 'automation-review', taskType: 'failure_triage', jiraKey: 'BCIN-1', costUsd: 9 })
    const old = { ...plan('BCIN-1', 1), date: '2026-10-01' }
    const author = record('author:BCIN-1', { skill: 'qa-wdio-author', taskType: 'author_run', runId: 'BCIN-1-author', costUsd: 1 })
    const view = featureRounds([other, old, author, plan('BCIN-1', 2)], { filter: { from: '2026-11-01' } })
    expect(view.features.map((f) => f.rounds.map((r) => r.skill))).toEqual([['qa-test-plan', 'qa-wdio-author']])
  })

  it('a feature filter keeps that feature only (task-metric rows carry their key in the facts, not the dims)', () => {
    const view = featureRounds([plan('BCIN-1', 1), plan('BCIN-2', 1), plan('none', 1, { roundId: 'none@plan-r1' })], { filter: { feature: 'BCIN-2' } })
    expect(view.features.map((f) => f.key)).toEqual(['BCIN-2'])
    expect(view.all.n).toBe(1)
    const noKey = featureRounds([plan('BCIN-1', 1), plan('none', 1, { roundId: 'none@plan-r1' })], { filter: { feature: '(no feature key)' } })
    expect(noKey.features.map((f) => f.key)).toEqual([null])
  })
})

describe('featureRounds: round entries and their order', () => {
  it('plan rounds by folder then n, then test runs by runId, then author runs', () => {
    const author = record('author:BCIN-1', { skill: 'qa-wdio-author', taskType: 'author_run', runId: 'BCIN-1-a', costUsd: 1 })
    const rows = [author, run('20261120-1000', 'BCIN-1'), plan('BCIN-1', 10), run('20261118-0952', 'BCIN-1'), plan('BCIN-1-formal', 1), plan('BCIN-1', 2)]
    const ids = featureRounds(rows, options).features[0].rounds.map((r) => r.id ?? r.folder)
    expect(ids).toEqual(['BCIN-1@plan-r2', 'BCIN-1@plan-r10', 'BCIN-1@plan-r1', 'BCIN-1@run-20261118-0952', 'BCIN-1@run-20261120-1000', 'BCIN-1-a'])
  })

  it('explore runs sit after the test runs and before the author runs, by runId (X7b)', () => {
    const author = record('author:BCIN-1', { skill: 'qa-wdio-author', taskType: 'author_run', runId: 'BCIN-1-a', costUsd: 1 })
    const rows = [author, explore('20261127-1015', 'BCIN-1'), run('20261120-1000', 'BCIN-1'), explore('20261126-0900', 'BCIN-1'), plan('BCIN-1', 1)]
    const rounds = featureRounds(rows, options).features[0].rounds
    expect(rounds.map((r) => r.skill)).toEqual(['qa-test-plan', 'qa-test-run', 'qa-test-explore', 'qa-test-explore', 'qa-wdio-author'])
    expect(rounds.map((r) => r.id ?? r.folder)).toEqual(['BCIN-1@plan-r1', 'BCIN-1@run-20261120-1000', 'BCIN-1@explore-20261126-0900', 'BCIN-1@explore-20261127-1015', 'BCIN-1-a'])
  })

  it('a round carries its skill, version, folder, n, verdict, decision and reason, cost source, steps and attempts', () => {
    const r2 = plan('BCIN-6386-formal', 2, { decision: 'approved', agentVerdict: 'review', context: { folder: 'BCIN-6386-formal', decision_reason: 'ok', unstamped_activity: 0 } })
    const [round] = featureRounds([r2], options).features[0].rounds
    expect(round).toMatchObject({
      id: 'BCIN-6386@plan-r2', skill: 'qa-test-plan', taskType: 'plan_round', harnessVersion: '0.2.0', folder: 'BCIN-6386-formal', n: 2,
      verdict: 'review', decision: 'approved', decisionReason: 'ok', costSource: 'transcript', usd: 3.75, steps: PLAN_STEPS, attempts: r2.facts.attempts,
    })
    const [testRun] = featureRounds([run('20261118-0952', 'BCIN-6386')], options).features[0].rounds
    expect(testRun).toMatchObject({ folder: '20261118-0952', n: null, decisionReason: null, verdict: 'finished' })
  })

  it('round totals split USD by skill and by TLA+ / PBT step group, and sum tokens, AI and machine time', () => {
    const [round] = featureRounds([plan('BCIN-1', 1)], options).features[0].rounds
    expect(round.totals).toEqual({
      usd: 3.75, planUsd: 3.75, runUsd: 0, exploreUsd: 0, authorUsd: 0, tlaUsd: 0.5, pbtUsd: 0.25, tokens: 300, aiSeconds: 30,
      machineSeconds: 635, tlaMachineSeconds: 37, pbtMachineSeconds: 598, ownerMinutes: 5, gateWallSeconds: 600, planGateSeconds: 600, runGateSeconds: 0, elapsedSeconds: 1000, unstampedActivity: 0,
    })
  })
})

describe('featureRounds: explore rounds (X7b)', () => {
  it('a qa-test-explore record is a round of its Jira key; its USD lands in exploreUsd only', () => {
    const view = featureRounds([plan('BCIN-1', 1), explore('20261127-1015', 'BCIN-1')], options)
    expect(view.features.map((f) => f.key)).toEqual(['BCIN-1'])
    const round = view.features[0].rounds[1]
    expect(round).toMatchObject({ skill: 'qa-test-explore', taskType: 'explore_run', folder: '20261127-1015', verdict: 'ok', usd: 2.5 })
    expect(round.totals).toMatchObject({ usd: 2.5, exploreUsd: 2.5, planUsd: 0, runUsd: 0, authorUsd: 0, planGateSeconds: 0, runGateSeconds: 0 })
    expect(view.features[0].totals).toMatchObject({ usd: 6.25, planUsd: 3.75, exploreUsd: 2.5 })
  })

  it('Bombadil machine time counts as machine time, never as plan-time PBT', () => {
    const [round] = featureRounds([explore('20261127-1015', 'BCIN-1')], options).features[0].rounds
    expect(round.totals).toMatchObject({ machineSeconds: 3324, pbtMachineSeconds: 0, pbtUsd: 0, tlaUsd: 0, tokens: 250 })
  })

  it('an unavailable explore run blanks exploreUsd and the feature USD, not the plan USD', () => {
    const view = featureRounds([plan('BCIN-1', 1), explore('R1', 'BCIN-1', { costUsd: null, costSource: 'unavailable' })], options)
    expect(view.features[0].totals).toMatchObject({ usd: null, exploreUsd: null, planUsd: 3.75 })
    expect([view.features[0].k, view.features[0].n]).toEqual([1, 2])
  })

  it('an explore run keyed by an environment id only (no Jira key) is the no-feature row', () => {
    const view = featureRounds([explore('R1', null, { roundId: 'tec-l-1183620@explore-R1', context: { jira_key: null, unstamped_activity: 0 } })], options)
    expect(view.features.map((f) => f.key)).toEqual([null])
  })
})

describe('featureRounds: totals', () => {
  const rows = [plan('BCIN-1', 1), plan('BCIN-1', 2, { costUsd: 1.5, humanMinutes: 7 }), run('20261118-0952', 'BCIN-1')]

  it('feature totals equal the sum of its rounds for every field, with k / n priced rounds', () => {
    const feature = featureRounds(rows, options).features[0]
    expect(Object.keys(feature.totals)).toEqual([...TOTAL_KEYS])
    TOTAL_KEYS.forEach((key) => expect([key, feature.totals[key]]).toEqual([key, feature.rounds.reduce((s, r) => s + r.totals[key], 0)]))
    expect(feature.totals).toMatchObject({ usd: 11.25, planUsd: 5.25, runUsd: 6, tlaUsd: 1, tokens: 1200, ownerMinutes: 14 })
    expect([feature.k, feature.n]).toEqual([3, 3])
  })

  it('gate clock: plan rounds and test runs sum apart; a test run with no gate clock blanks only runGateSeconds', () => {
    const view = featureRounds([plan('BCIN-1', 1, { gateWallSeconds: 100 }), run('20261118-0952', 'BCIN-1', { gateWallSeconds: null })], options)
    const feature = view.features[0]
    expect(feature.totals).toMatchObject({ planGateSeconds: 100, runGateSeconds: null })
    expect(Object.hasOwn(feature.totals, 'gateWallSeconds')).toBe(false)
    expect(feature.rounds.map((r) => r.totals.gateWallSeconds)).toEqual([100, null])
  })

  it('unstamped activity counts problems: a record that predates the field (null) adds nothing, never blanks the sum', () => {
    const rows = [plan('BCIN-1', 1, { context: { folder: 'BCIN-1', unstamped_activity: 2 } }), plan('BCIN-1', 2, { context: { folder: 'BCIN-1', unstamped_activity: null } }),
      run('20261118-0952', 'BCIN-1', { context: { unstamped_activity: 1 } })]
    const feature = featureRounds(rows, options).features[0]
    expect(feature.rounds.map((r) => r.totals.unstampedActivity)).toEqual([2, null, 1])
    expect(feature.totals.unstampedActivity).toBe(3)
  })

  it('one unavailable round makes the feature USD null (never 0) but k / n stay correct; known columns still sum', () => {
    const unavailable = run('20261120-1000', 'BCIN-1', { costUsd: null, costSource: 'unavailable' })
    const view = featureRounds([...rows, unavailable], options)
    expect(view.features[0].totals).toMatchObject({ usd: null, runUsd: null, planUsd: 5.25 })
    expect([view.features[0].k, view.features[0].n]).toEqual([3, 4])
    expect(view.all).toMatchObject({ k: 3, n: 4 })
    expect(view.all.totals.usd).toBeNull()
  })

  it('pricedUsd: a partly priced feature carries the priced rounds\' USD as a lower bound, k / n per column; totals stay null', () => {
    const unavailable = run('20261120-1000', 'BCIN-1', { costUsd: null, costSource: 'unavailable' })
    const view = featureRounds([...rows, unavailable], options)
    const expected = { usd: { sum: 11.25, k: 3, n: 4 }, planUsd: { sum: 5.25, k: 2, n: 2 }, runUsd: { sum: 6, k: 1, n: 2 }, exploreUsd: { sum: 0, k: 0, n: 0 }, authorUsd: { sum: 0, k: 0, n: 0 } }
    expect(view.features[0].pricedUsd).toEqual(expected)
    expect(view.all.pricedUsd).toEqual(expected)
    expect(view.features[0].totals.usd).toBeNull()
  })

  it('pricedUsd: all rounds priced → sum equals the total; no round priced → sum 0 with k 0', () => {
    expect(featureRounds(rows, options).features[0].pricedUsd.usd).toEqual({ sum: 11.25, k: 3, n: 3 })
    const none = featureRounds([plan('BCIN-2', 1, { costUsd: null })], options)
    expect(none.features[0].pricedUsd.usd).toEqual({ sum: 0, k: 0, n: 1 })
    expect(featureRounds([], options).all.pricedUsd.usd).toEqual({ sum: 0, k: 0, n: 0 })
  })

  it('a record with steps null: step-derived USD, tokens, AI and machine time are null, the round USD is kept', () => {
    const [round] = featureRounds([plan('BCIN-1', 1, { steps: null })], options).features[0].rounds
    expect(round.steps).toBeNull()
    expect(round.totals).toMatchObject({ usd: 3.75, planUsd: 3.75, tlaUsd: null, pbtUsd: null, tokens: null, aiSeconds: null, machineSeconds: null, tlaMachineSeconds: null })
  })

  it('machine seconds sum only the steps that report them (a non-machine step reports null); USD stays strict', () => {
    const steps = [step('model-run', 'tla', null, { machine: 28 }), step('draft', 'agent', 1, { machine: null })]
    const [round] = featureRounds([plan('BCIN-1', 1, { steps })], options).features[0].rounds
    expect(round.totals).toMatchObject({ machineSeconds: 28, tlaMachineSeconds: 28, pbtMachineSeconds: 0, tlaUsd: null, pbtUsd: 0 })
  })

  it('features sort by USD descending, null USD after priced ones, the no-feature row last', () => {
    const view = featureRounds([
      plan('none', 1, { roundId: 'none@plan-r1', costUsd: 999 }), plan('BCIN-1', 1, { costUsd: 1 }),
      plan('BCIN-2', 1, { costUsd: null }), plan('BCIN-3', 1, { costUsd: 5 }),
    ], options)
    expect(view.features.map((f) => f.key)).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2', null])
  })

  it('all sums every round once; no rows → no features and n 0', () => {
    expect(featureRounds(rows, options).all).toMatchObject({ k: 3, n: 3, totals: { usd: 11.25 } })
    expect(featureRounds([], options)).toMatchObject({ features: [], all: { k: 0, n: 0 } })
  })
})
