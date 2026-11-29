// featureStage: where each feature's plan, run and explore work stands, and its last activity day. Pure.
import { describe, expect, it } from 'vitest'
import { featureStages } from '../../lib/ui/featureStage.mjs'

const source = { kind: 't', ref: 't', hash: null, readAt: '2026-11-29T00:00:00Z' }
const row = (lane, id, date, facts) => ({ id: `${lane}:${id}`, lane, date, project: null, view: null, job: null, model: null, source, facts })
const plan = (folder, date, status, statusRaw) => row('plan-scenario', `${folder}:plan`, date, { kind: 'plan', key: folder.split(/-(?=[a-z])/)[0], folder, status, statusRaw })
const scenario = (folder, date) => row('plan-scenario', `${folder}:scenario:TC-01`, date, { kind: 'scenario', key: folder, folder, caseId: 'TC-01' })
const run = (feature, name, date, runState) => row('run-finding', `${feature}:${name}:run`, date, { kind: 'run', feature, run: name, runState })
const explore = (key, name, date, state) => row('explore-run', `${key}:${name}`, date, { key, run: name, state })
const author = (key, date) => row('author-pr', `repo#${date}`, date, { key })

const stageOf = (rows, key) => featureStages(rows).get(key)

describe('featureStages: plan', () => {
  it('a plan in owner review is in progress, labelled with its raw status', () => {
    expect(stageOf([plan('BCFR-6864', '2026-11-28', 'active', 'skeleton')], 'BCFR-6864').stage.plan)
      .toEqual({ state: 'in-progress', label: 'skeleton', folder: 'BCFR-6864' })
  })

  it('an approved folder wins over a newer folder still in progress', () => {
    const rows = [plan('BCIN-1140', '2026-11-01', 'approved', 'approved'), plan('BCIN-1140-web', '2026-11-10', 'active', 'in-review')]
    expect(stageOf(rows, 'BCIN-1140').stage.plan).toEqual({ state: 'approved', label: 'approved', folder: 'BCIN-1140' })
  })

  it('otherwise the newest folder stands; an abandoned plan reads abandoned', () => {
    const rows = [plan('BCIN-7', '2026-11-01', 'active', 'draft'), plan('BCIN-7-v2', '2026-11-05', 'abandoned', 'superseded')]
    expect(stageOf(rows, 'BCIN-7').stage.plan).toEqual({ state: 'abandoned', label: 'superseded', folder: 'BCIN-7-v2' })
  })

  it('scenario rows do not make a plan stage; no plan row is null', () => {
    expect(stageOf([scenario('BCIN-8', '2026-11-02'), author('BCIN-8', '2026-11-03')], 'BCIN-8').stage.plan).toBeNull()
  })
})

describe('featureStages: run and explore', () => {
  it('the newest run stands: running and paused are in progress, finished is finished', () => {
    const rows = [run('BCIN-9', '20261101-0900', '2026-11-01', 'finished'), run('BCIN-9', '20261105-0900', '2026-11-05', 'paused')]
    expect(stageOf(rows, 'BCIN-9').stage.run).toEqual({ state: 'in-progress', label: 'paused', run: '20261105-0900' })
    expect(stageOf([run('BCIN-9', 'r', '2026-11-01', 'finished')], 'BCIN-9').stage.run).toEqual({ state: 'finished', label: 'finished', run: 'r' })
  })

  it('a run without a run state is unknown', () => {
    expect(stageOf([run('BCIN-9', 'r', '2026-11-01', null)], 'BCIN-9').stage.run).toEqual({ state: 'unknown', label: 'unknown', run: 'r' })
  })

  it('variant run folders roll up under their key', () => {
    expect(stageOf([run('BCIN-1140-web', 'r', '2026-11-01', 'running')], 'BCIN-1140').stage.run.state).toBe('in-progress')
  })

  it('explore: running and awaiting triage are in progress, triaged is done, the rest stopped', () => {
    const state = (s) => stageOf([explore('PILOT-1', 'r', '2026-11-27', s)], 'PILOT-1').stage.explore.state
    expect(['running', 'awaiting-triage', 'triaged', 'stopped', 'invalid', 'incomplete'].map(state))
      .toEqual(['in-progress', 'in-progress', 'triaged', 'stopped', 'stopped', 'stopped'])
    expect(stageOf([explore('PILOT-1', 'r', '2026-11-27', 'awaiting-triage')], 'PILOT-1').stage.explore.label).toBe('awaiting triage')
  })
})

describe('featureStages: last activity', () => {
  it('the newest day of the feature work rows (plan, run, explore, author)', () => {
    const rows = [plan('BCIN-5', '2026-11-02', 'approved', 'approved'), run('BCIN-5', 'r', '2026-11-20', 'finished'), author('BCIN-5', '2026-11-12')]
    expect(stageOf(rows, 'BCIN-5').lastActivity).toBe('2026-11-20')
  })

  it('an escape or defect row is not feature work, so it gives no stage entry', () => {
    const rows = [row('escape', 'BCIN-6', '2026-11-25', { feature: 'BCIN-6' })]
    expect(stageOf(rows, 'BCIN-6')).toBeUndefined()
  })

  it('a missing key has no entry; the result is a new map each call', () => {
    const rows = [plan('BCIN-5', '2026-11-02', 'approved', 'approved')]
    expect(featureStages(rows)).not.toBe(featureStages(rows))
    expect(featureStages([]).size).toBe(0)
  })
})
