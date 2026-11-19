import { describe, it, expect } from 'vitest'
import { adapter } from '../../../lib/adapters/wdio-jenkins/index.mjs'
import { assertAdapter } from '../../../../../../lib/qa-review/index.mjs'
import { judgeContext } from '../../../lib/adapters/wdio-jenkins/judgeContext.mjs'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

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

  it('judgeContext is the bounded spec-aware context (it block, helpers, fields)', () => {
    expect(adapter.judgeContext).toBe(judgeContext)
    const titles = adapter.judgeContext({ excerpt: 'x', attempts: [], signals: [], account: {}, project: {}, object: {}, server: {}, testRepo: {} }).map((s) => s.title)
    expect(titles).toEqual(['Console excerpt', 'Attempts', 'Resolved fields', 'Unresolved fields'])
  })

  it('gather attaches spec sources when io has a git boundary', async () => {
    const consoleText = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'parse', 'fixtures', 'menubar-1031.console.txt'), 'utf8')
    const io = {
      jenkins: { console: async () => consoleText },
      git: { hasCommit: async () => true, fetchBranch: async () => ({ ok: true }), show: async (sha, path) => (path.endsWith('.spec.js') ? "it('[TC85654] t', () => {})\n" : null) },
      fs: { writeText: async () => {} },
    }
    const snap = { job: 'J', source: 'V', assessedBuild: { number: 3, url: 'http://j/job/J/3/', result: 'FAILURE', timestamp: 1 } }
    const [raw] = await adapter.gather(snap, { testRepo: { specRoot: 'tests/wdio', branch: 'm2021' } }, io, '/run')
    expect(Object.keys(raw.specSources.files)).toEqual(['tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js'])
  })
})
