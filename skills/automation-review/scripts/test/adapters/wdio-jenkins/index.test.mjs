import { describe, it, expect } from 'vitest'
import { adapter } from '../../../lib/adapters/wdio-jenkins/index.mjs'
import { assertAdapter } from '../../../../../../lib/qa-review/index.mjs'

describe('wdio-jenkins adapter object', () => {
  it('passes assertAdapter', () => {
    expect(assertAdapter(adapter)).toEqual({ ok: true, errors: [] })
  })

  it('gather fetches one job console through io', async () => {
    const files = new Map()
    const io = {
      jenkins: { console: async () => 'text' },
      fs: { writeText: async (p, t) => { files.set(p, t) } },
    }
    const snap = { job: 'J', source: 'V', assessedBuild: { number: 3, url: 'http://j/job/J/3/', result: 'FAILURE', timestamp: 1 } }
    const [raw] = await adapter.gather(snap, {}, io, '/run')
    expect(raw).toMatchObject({ job: 'J', source: 'V', parent: null, consolePath: 'evidence/_consoles/J_3.txt', consoleText: 'text' })
    expect(files.get('/run/evidence/_consoles/J_3.txt')).toBe('text')
  })
})
