import { describe, it, expect } from 'vitest'
import { snapshotFromJenkins } from '../../../lib/adapters/wdio-jenkins/snapshot.mjs'
import { maxParentBuilds, roundBuilds, selectRoundLive } from '../../../lib/adapters/wdio-jenkins/roundGather.mjs'

const J = 'http://jenkins.test:8080/job'
const view = (jobs) => ({ view: 'Grid', jobs: jobs.map(([name, n, result, parent, pn]) => ({
  name, url: `${J}/${name}/`, color: 'red', buildable: true, inQueue: false,
  lastBuild: { number: n, url: `${J}/${name}/${n}/`, result, timestamp: 1000 + n, building: false, causes: parent ? [{ upstreamProject: parent, upstreamBuild: pn }] : [] },
  lastCompletedBuild: { number: n, url: `${J}/${name}/${n}/`, result, timestamp: 1000 + n },
})) })
const snaps = (jobs) => snapshotFromJenkins(view(jobs), { source: 'Grid' })
const JOBS = [['Mj', 7, 'FAILURE'], ['A', 5, 'FAILURE', 'Mj', 7], ['B', 6, 'SUCCESS', 'Mj', 7], ['Old', 2, 'FAILURE', 'Mj', 6]]

const fakeIo = (parents, extra = {}) => {
  const calls = []
  return {
    calls,
    jenkins: {
      parentBuild: async (job, n) => {
        calls.push(['parentBuild', job, n])
        const p = parents[`${job}#${n}`]
        if (!p) throw new Error(`jenkins status ${job}#${n} failed (HTTP 404)`)
        return p
      },
      recentBuilds: async (job, limit) => { calls.push(['recentBuilds', job, limit]); return extra.recent?.[job] ?? [] },
      build: async (job, n) => { calls.push(['build', job, n]); return extra.builds?.[`${job}#${n}`] ?? { number: n, url: `${J}/${job}/${n}/`, result: 'FAILURE', timestamp: 5 } },
    },
  }
}
const P7 = { number: 7, building: false, timestamp: 1, result: 'FAILURE', platformVersion: '11.6.1' }

describe('maxParentBuilds', () => {
  it('the largest first-cause build number seen per parent project', () => {
    expect(maxParentBuilds(snaps(JOBS))).toEqual({ Mj: 7 })
  })
})

describe('selectRoundLive', () => {
  it('reads each parent at its largest seen build and selects the round on its version', async () => {
    const io = fakeIo({ 'Mj#7': P7 })
    const round = await selectRoundLive({ pipeline: 'grid', snapshots: snaps(JOBS), io })
    expect(io.calls).toEqual([['parentBuild', 'Mj', 7]])
    expect(round.roundId).toBe('grid@11.6.1')
    expect(round.jobs.map((j) => j.job)).toEqual(['A', 'B'])
    expect(round.excluded).toEqual([{ job: 'Mj', reason: 'multijob' }])
    expect(round.stragglers.map((s) => s.job)).toEqual(['Old'])
  })

  it('an unreachable parent is stored as an error and its children are stragglers', async () => {
    const io = fakeIo({})
    const round = await selectRoundLive({ pipeline: 'grid', snapshots: snaps(JOBS), io })
    expect(round.roundId).toBeNull()
    expect(round.stragglers.every((s) => s.reason === 'unknown-parent')).toBe(true)
  })

  it('drops builds an earlier run of the round already reviewed (reviewedFor gets the roundId)', async () => {
    const asked = []
    const reviewedFor = async (id) => { asked.push(id); return [{ job: 'A', build: 5 }] }
    const round = await selectRoundLive({ pipeline: 'grid', snapshots: snaps(JOBS), io: fakeIo({ 'Mj#7': P7 }), reviewedFor })
    expect(asked).toEqual(['grid@11.6.1'])
    expect(round.jobs.map((j) => j.job)).toEqual(['B'])
    expect(round.alreadyReviewed).toEqual([{ job: 'A', build: 5 }])
  })

  it('--platform-version of an older round reads the older parent builds and the children recent builds', async () => {
    const io = fakeIo({ 'Mj#7': P7, 'Mj#6': { ...P7, number: 6, platformVersion: '11.5.9' } }, {
      recent: { Old: [{ number: 2, building: false, result: 'FAILURE', timestamp: 9, causes: [{ upstreamProject: 'Mj', upstreamBuild: 6 }] }] },
    })
    const round = await selectRoundLive({ pipeline: 'grid', snapshots: snaps(JOBS), io, platformVersion: '11.5.9' })
    expect(round.roundId).toBe('grid@11.5.9')
    expect(round.jobs.map((j) => [j.job, j.build])).toEqual([['Old', 2]])
    expect(io.calls.some((c) => c[0] === 'recentBuilds' && c[1] === 'Old')).toBe(true)
  })

  it('does not read recent builds without a requested version', async () => {
    const io = fakeIo({ 'Mj#7': P7 })
    await selectRoundLive({ pipeline: 'grid', snapshots: snaps(JOBS), io })
    expect(io.calls.filter((c) => c[0] === 'recentBuilds')).toEqual([])
  })
})

describe('roundBuilds', () => {
  it('uses the snapshot build when it is the round build, io.jenkins.build otherwise', async () => {
    const snapshots = snaps(JOBS)
    const io = fakeIo({ 'Mj#7': P7 })
    const round = { jobs: [{ job: 'A', build: 5, state: 'failed' }, { job: 'Old', build: 1, state: 'failed' }] }
    const { byJob, warnings } = await roundBuilds(round, snapshots, io)
    expect(byJob.get('A')).toEqual({ number: 5, url: `${J}/A/5/`, timestamp: 1005, result: 'FAILURE' })
    expect(byJob.get('Old')).toMatchObject({ number: 1, result: 'FAILURE' })
    expect(io.calls).toEqual([['build', 'Old', 1]])
    expect(warnings).toEqual([])
  })

  it('a build that cannot be read falls back to a derived url and warns', async () => {
    const io = { jenkins: { build: async () => { throw new Error('jenkins status Old#1 failed (HTTP 404)') } } }
    const { byJob, warnings } = await roundBuilds({ jobs: [{ job: 'Old', build: 1, state: 'failed' }] }, snaps(JOBS), io)
    expect(byJob.get('Old')).toMatchObject({ number: 1, url: `${J}/Old/1/` })
    expect(warnings[0]).toMatch(/Old#1/)
  })
})
