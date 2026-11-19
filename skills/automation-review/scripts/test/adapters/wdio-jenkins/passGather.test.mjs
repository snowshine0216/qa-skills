// Consoles for clearance (SPEC-outcomes "Seeing a pass"): green builds only for jobs with open
// calls, and the failing build of a passing call whose commit or Library build is unknown.
import { describe, it, expect } from 'vitest'
import { failRefs, gatherFailConsoles, gatherPassConsoles, passRefs } from '../../../lib/adapters/wdio-jenkins/passGather.mjs'

const snap = (job, result, state = 'passed', number = 9) => ({
  job, source: 'ReportEditor', state, assessedBuild: result ? { number, url: `http://j/${job}/${number}/`, timestamp: 1, result } : null,
})
const SNAPSHOTS = [
  snap('Menubar', 'SUCCESS', 'passed', 1040),
  snap('Green', 'SUCCESS'),
  snap('Red', 'FAILURE', 'failed'),
  snap('Off', 'SUCCESS', 'disabled'),
  snap('Never', null, 'not-built'),
  snap('Menubar', 'SUCCESS', 'passed', 1040), // listed in a second view
]

const fakeIo = (calls, texts = {}) => ({
  jenkins: {
    console: async (job, n) => {
      calls.push([job, n])
      if (texts[`${job}#${n}`] === undefined) throw new Error(`jenkins console ${job}#${n} failed (exit 22)`)
      return texts[`${job}#${n}`]
    },
  },
  fs: { writeText: async (path, text) => calls.push(['write', path.slice(path.indexOf('evidence/')), text.length]) },
})

describe('passRefs (pure)', () => {
  it('green, enabled jobs with open calls, once each, not already gathered', () => {
    const refs = passRefs(SNAPSHOTS, new Set(['Menubar', 'Red', 'Off', 'Never', 'Gathered']), [{ job: 'Gathered' }])
    expect(refs).toEqual([{ job: 'Menubar', source: 'ReportEditor', parent: null, build: SNAPSHOTS[0].assessedBuild }])
  })
  it('no open calls → nothing to fetch', () => {
    expect(passRefs(SNAPSHOTS, new Set(), [])).toEqual([])
  })
})

describe('gatherPassConsoles', () => {
  it('fetches and saves only the bounded green consoles', async () => {
    const calls = []
    const raws = await gatherPassConsoles(SNAPSHOTS, new Set(['Menubar']), [], fakeIo(calls, { 'Menubar#1040': 'console text' }), '/run')
    expect(calls).toEqual([['Menubar', 1040], ['write', 'evidence/_consoles/Menubar_1040.txt', 12]])
    expect(raws).toEqual([expect.objectContaining({ job: 'Menubar', consolePath: 'evidence/_consoles/Menubar_1040.txt', consoleText: 'console text', consoleError: null })])
  })
})

describe('failRefs / gatherFailConsoles', () => {
  const pair = (call) => ({ call, pass: { job: call.job, build: 1040 } })
  it('the failing build of each passing call missing its commit or Library build, once per job#build', () => {
    const refs = failRefs([
      pair({ job: 'Menubar', build: 1030, commit: null, libraryVersion: null }),
      pair({ job: 'Menubar', build: 1030, commit: null, libraryVersion: '1' }),
      pair({ job: 'Menubar', build: 1031, commit: 'abcdef1', libraryVersion: '1' }),
      pair({ job: 'Menubar', build: null, commit: null, libraryVersion: null }),
    ])
    expect(refs).toEqual([{ job: 'Menubar', source: null, parent: null, build: { number: 1030, result: null } }])
  })

  it('a console that cannot be read is recorded, never thrown', async () => {
    const calls = []
    const raws = await gatherFailConsoles(failRefs([pair({ job: 'Menubar', build: 1030, commit: null, libraryVersion: null })]), fakeIo(calls), '/run')
    expect(raws).toEqual([expect.objectContaining({ job: 'Menubar', consoleText: null, consoleError: 'jenkins console Menubar#1030 failed (exit 22)' })])
  })
})
