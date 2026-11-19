import { describe, it, expect } from 'vitest'
import {
  VIEW_SNAPSHOT_TREE,
  viewSnapshotPath,
  normalizeViewSnapshot,
} from '../../lib/view-snapshot/viewSnapshot.mjs'

describe('VIEW_SNAPSHOT_TREE', () => {
  it('requests lastBuild with building and lastCompletedBuild', () => {
    expect(VIEW_SNAPSHOT_TREE).toBe(
      'jobs[name,url,color,buildable,'
      + 'lastBuild[number,url,result,timestamp,building],'
      + 'lastCompletedBuild[number,url,result,timestamp]]',
    )
  })
})

describe('viewSnapshotPath', () => {
  it('builds the view api path with the tree query', () => {
    expect(viewSnapshotPath('ReportEditor'))
      .toBe(`/view/ReportEditor/api/json?tree=${VIEW_SNAPSHOT_TREE}`)
  })

  it('encodes the raw view name', () => {
    expect(viewSnapshotPath('Report Editor/A')).toMatch(/^\/view\/Report%20Editor%2FA\/api\/json\?tree=/)
  })
})

const running = {
  _class: 'hudson.model.FreeStyleProject',
  name: 'Job_A',
  url: 'http://j/job/Job_A/',
  color: 'red_anime',
  buildable: true,
  lastBuild: { _class: 'x', number: 12, url: 'http://j/job/Job_A/12/', result: null, timestamp: 1700, building: true },
  lastCompletedBuild: { _class: 'x', number: 11, url: 'http://j/job/Job_A/11/', result: 'FAILURE', timestamp: 1600 },
}

describe('normalizeViewSnapshot', () => {
  it('keeps only the requested fields and the view name', () => {
    expect(normalizeViewSnapshot('ReportEditor', { _class: 'v', jobs: [running] })).toEqual({
      view: 'ReportEditor',
      jobs: [{
        name: 'Job_A',
        url: 'http://j/job/Job_A/',
        color: 'red_anime',
        buildable: true,
        lastBuild: { number: 12, url: 'http://j/job/Job_A/12/', result: null, timestamp: 1700, building: true },
        lastCompletedBuild: { number: 11, url: 'http://j/job/Job_A/11/', result: 'FAILURE', timestamp: 1600 },
      }],
    })
  })

  it('maps missing builds and fields to null', () => {
    const job = { name: 'New', url: 'http://j/job/New/', color: 'notbuilt', lastBuild: null }
    expect(normalizeViewSnapshot('V', { jobs: [job] }).jobs[0]).toEqual({
      name: 'New',
      url: 'http://j/job/New/',
      color: 'notbuilt',
      buildable: null,
      lastBuild: null,
      lastCompletedBuild: null,
    })
  })

  it('defaults building to false and result to null on a partial build', () => {
    const job = { name: 'P', lastBuild: { number: 3, url: 'u', timestamp: 5 } }
    expect(normalizeViewSnapshot('V', { jobs: [job] }).jobs[0].lastBuild)
      .toEqual({ number: 3, url: 'u', result: null, timestamp: 5, building: false })
  })

  it('returns an empty job list for a missing or non-object body', () => {
    expect(normalizeViewSnapshot('V', null)).toEqual({ view: 'V', jobs: [] })
    expect(normalizeViewSnapshot('V', { raw: 'html' })).toEqual({ view: 'V', jobs: [] })
  })

  it('does not mutate its input', () => {
    const body = Object.freeze({ jobs: Object.freeze([Object.freeze({ ...running })]) })
    expect(() => normalizeViewSnapshot('V', body)).not.toThrow()
  })
})
