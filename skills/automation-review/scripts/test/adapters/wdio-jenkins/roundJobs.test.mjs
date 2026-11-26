import { describe, it, expect } from 'vitest'
import { reviewRefs, roundOutcome, roundRecord, roundSnapshots, toReview } from '../../../lib/adapters/wdio-jenkins/roundJobs.mjs'

const J = 'http://jenkins.test:8080/job'
const snap = (job, last, extra = {}) => ({
  kind: 'JobSnapshot', source: 'Grid', job, url: `${J}/${job}/`, state: 'failed',
  lastBuild: { number: last, url: `${J}/${job}/${last}/`, timestamp: 1000 + last, building: false, result: 'FAILURE', causes: [] },
  assessedBuild: { number: last, url: `${J}/${job}/${last}/`, timestamp: 1000 + last, result: 'FAILURE' },
  olderCompleted: false, notAssessedReason: null, ...extra,
})
const round = (over = {}) => ({
  roundId: 'grid@1.0', platformVersion: '1.0', parents: [{ project: 'P', build: 7, building: false, startedAt: 1, platformVersion: '1.0' }],
  jobs: [], pending: [], stragglers: [], excluded: [], alreadyReviewed: [], isPending: false, ...over,
})
const failed = { job: 'A', source: 'Grid', parent: 'P#7', build: 5, state: 'failed' }
const passed = { job: 'B', source: 'Grid', parent: 'P#7', build: 9, state: 'passed' }

describe('roundOutcome', () => {
  it('review when a failing round build is left', () => expect(roundOutcome(round({ jobs: [failed, passed] }))).toBe('review'))
  it('already-reviewed when nothing failing is left and nothing is pending', () => {
    expect(roundOutcome(round({ jobs: [passed], alreadyReviewed: [{ job: 'A', build: 5 }] }))).toBe('already-reviewed')
  })
  it('pending when nothing finished failing but a job is pending', () => {
    expect(roundOutcome(round({ jobs: [passed], pending: [{ job: 'C', build: 3, reason: 'building', startedAt: 1 }], isPending: true }))).toBe('pending')
  })
  it('review wins over pending (finished jobs are reviewed, pending are listed)', () => {
    expect(roundOutcome(round({ jobs: [failed], pending: [{ job: 'C', build: 3, reason: 'building', startedAt: 1 }], isPending: true }))).toBe('review')
  })
  it('no-round when no parent carries a version', () => expect(roundOutcome(round({ roundId: null, platformVersion: null }))).toBe('no-round'))
  it('clean when the round finished green and no earlier run reviewed it: a run with no cases still records the round (TC frequency denominator)', () => {
    expect(roundOutcome(round({ jobs: [passed] }))).toBe('clean')
  })
  it('already-reviewed (not clean) once an earlier run recorded the round, even when a passing build finished since', () => {
    expect(roundOutcome(round({ jobs: [passed], alreadyReviewed: [{ job: 'B', build: 8 }] }))).toBe('already-reviewed')
  })
  it('already-reviewed when the round has no finished child at all and nothing pending', () => {
    expect(roundOutcome(round({ jobs: [] }))).toBe('already-reviewed')
  })
})

describe('toReview / roundRecord', () => {
  it('toReview keeps failed, unstable and aborted round jobs only', () => {
    const jobs = [failed, passed, { ...failed, job: 'U', state: 'unstable' }, { ...failed, job: 'X', state: 'aborted' }]
    expect(toReview(round({ jobs })).map((j) => j.job)).toEqual(['A', 'U', 'X'])
  })
  it('roundRecord is the run.json round: reviewed is { job, build } only', () => {
    const r = round({ jobs: [failed, passed], pending: [{ job: 'C', build: null, reason: 'queued', startedAt: null }], stragglers: [{ job: 'S' }], excluded: [{ job: 'M', reason: 'multijob' }] })
    expect(roundRecord(r)).toEqual({
      roundId: 'grid@1.0', platformVersion: '1.0', parents: r.parents, reviewed: [{ job: 'A', build: 5 }], passed: [{ job: 'B', build: 9 }],
      pending: r.pending, stragglers: r.stragglers, excluded: r.excluded,
    })
  })
})

describe('reviewRefs', () => {
  it('one ref per failing round job: build record, no parent (a view job), the round parent kept', () => {
    const builds = new Map([['A', { number: 5, url: `${J}/A/5/`, timestamp: 5, result: 'FAILURE' }]])
    expect(reviewRefs(round({ jobs: [failed, passed] }), builds)).toEqual([
      { job: 'A', source: 'Grid', parent: null, roundParent: 'P#7', build: { number: 5, url: `${J}/A/5/`, timestamp: 5, result: 'FAILURE' } },
    ])
  })
})

describe('roundSnapshots', () => {
  it('lists round jobs at their round build, pending as running, and nothing else (no multijob, no straggler)', () => {
    const snaps = [snap('A', 5), snap('B', 9, { state: 'passed' }), snap('C', 2), snap('M', 77), snap('S', 3)]
    const builds = new Map([['A', { number: 5, url: 'u5', timestamp: 5, result: 'FAILURE' }], ['B', { number: 9, url: 'u9', timestamp: 9, result: 'SUCCESS' }]])
    const r = round({ jobs: [failed, passed], pending: [{ job: 'C', build: 3, reason: 'building', startedAt: 1 }], excluded: [{ job: 'M', reason: 'multijob' }], stragglers: [{ job: 'S' }] })
    const out = roundSnapshots(r, snaps, builds)
    expect(out.map((s) => [s.job, s.state])).toEqual([['A', 'failed'], ['B', 'passed'], ['C', 'running']])
    expect(out[0].assessedBuild).toEqual({ number: 5, url: 'u5', timestamp: 5, result: 'FAILURE' })
    expect(out[2]).toMatchObject({ assessedBuild: null, lastBuild: { number: 3, building: true } })
  })
})
