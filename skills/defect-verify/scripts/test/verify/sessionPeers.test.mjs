import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sessionPeers } from '../../lib/verify/sessionPeers.mjs'

const root = () => join(mkdtempSync(join(tmpdir(), 'dv-peers-')), 'output', 'defect-verify')
const run = (base, key, sessionId) => {
  const dir = join(base, key, '20261121T1000Z-claude')
  mkdirSync(join(dir, 'receipts'), { recursive: true })
  if (sessionId) writeFileSync(join(dir, 'receipts', 'session-claude-x.json'), JSON.stringify({ sessionId }))
  return dir
}

describe('sessionPeers', () => {
  it('lists the other run folders stamped by the same session, not itself or other sessions', () => {
    const base = root()
    const a = run(base, 'BCVE-1', 's1')
    const b = run(base, 'BCVE-2', 's1')
    run(base, 'BCVE-3', 's2')
    run(base, 'BCVE-4', null)
    expect(sessionPeers({ runDir: a, sessionId: 's1' })).toEqual([b])
  })
  it('is empty for a single run, a missing session id, and skips the pilot folder', () => {
    const base = root()
    const a = run(base, 'BCVE-1', 's1')
    mkdirSync(join(base, '_pilot', 'p1', 'receipts'), { recursive: true })
    writeFileSync(join(base, '_pilot', 'p1', 'receipts', 'session-claude-x.json'), JSON.stringify({ sessionId: 's1' }))
    expect(sessionPeers({ runDir: a, sessionId: 's1' })).toEqual([])
    expect(sessionPeers({ runDir: a, sessionId: null })).toEqual([])
  })
  it('does not follow a symlinked stamp', () => {
    const base = root()
    const a = run(base, 'BCVE-1', 's1')
    const b = run(base, 'BCVE-2', null)
    symlinkSync(join(a, 'receipts', 'session-claude-x.json'), join(b, 'receipts', 'session-claude-y.json'))
    expect(sessionPeers({ runDir: a, sessionId: 's1' })).toEqual([])
  })
})
