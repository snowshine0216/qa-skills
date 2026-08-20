import { describe, it, expect } from 'vitest'
import { closeOwnedSessions, ownedSessionNames } from '../closeOwnedSessions.mjs'

const listFeatClosedLanesOpen = `### Browsers
- qa-feat:
  - status: closed
- qa-feat-w1:
  - status: open
- qa-feat-w2:
  - status: open
- qa-feat-w3:
  - status: open
- qa-feat-w4:
  - status: open
- qa-feat-w5:
  - status: open
- other-feature:
  - status: open
`

const ALL_OWNED = [
  'qa-feat',
  'qa-feat-w1',
  'qa-feat-w2',
  'qa-feat-w3',
  'qa-feat-w4',
  'qa-feat-w5',
]

function recordingExec() {
  const calls = []
  const exec = (cmd, args) => {
    calls.push([cmd, args])
    return { status: 0, stdout: '', stderr: '' }
  }
  return { calls, exec }
}

function expectNamedCloses(calls, names) {
  expect(calls).toEqual(names.map((name) => ['playwright-cli', [`-s=${name}`, 'close']]))
  expect(calls.flatMap((call) => call[1])).not.toContain('close-all')
  expect(calls.flatMap((call) => call[1])).not.toContain('kill-all')
}

describe('ownedSessionNames', () => {
  it('returns the base plus w1..wN (default 5)', () => {
    expect(ownedSessionNames('qa-feat')).toEqual([
      'qa-feat',
      'qa-feat-w1',
      'qa-feat-w2',
      'qa-feat-w3',
      'qa-feat-w4',
      'qa-feat-w5',
    ])
  })
})

describe('closeOwnedSessions', () => {
  it('closes owned open lanes only, never close-all or kill-all', () => {
    const { calls, exec } = recordingExec()
    const result = closeOwnedSessions({
      baseName: 'qa-feat',
      listStdout: listFeatClosedLanesOpen,
      exec,
    })
    expect(result.closed).toEqual([
      'qa-feat-w1',
      'qa-feat-w2',
      'qa-feat-w3',
      'qa-feat-w4',
      'qa-feat-w5',
    ])
    expect(result.fallback).toBe(false)
    expectNamedCloses(calls, result.closed)
  })

  it('does not re-close closed lanes, and closes the base when it is open', () => {
    const { calls, exec } = recordingExec()
    const list = `### Browsers
- qa-feat:
  - status: open
- qa-feat-w1:
  - status: closed
- qa-feat-w2:
  - status: open
`
    const result = closeOwnedSessions({ baseName: 'qa-feat', listStdout: list, exec })
    expect(result.closed).toEqual(['qa-feat', 'qa-feat-w2'])
    expect(result.fallback).toBe(false)
    expectNamedCloses(calls, ['qa-feat', 'qa-feat-w2'])
  })

  it('closes only the owned name with status open when the list is usable', () => {
    const { calls, exec } = recordingExec()
    const list = `### Browsers
- qa-feat:
  - status: closed
- qa-feat-w1:
  - status: open
- qa-feat-w2:
  - status: closed
`
    const result = closeOwnedSessions({ baseName: 'qa-feat', listStdout: list, exec })
    expect(result.closed).toEqual(['qa-feat-w1'])
    expect(result.fallback).toBe(false)
    expectNamedCloses(calls, ['qa-feat-w1'])
  })

  it('closes nothing when the list is usable and no owned session is open', () => {
    const { calls, exec } = recordingExec()
    const result = closeOwnedSessions({
      baseName: 'qa-feat',
      listStdout: '### Browsers\n',
      exec,
    })
    expect(result.closed).toEqual([])
    expect(result.fallback).toBe(false)
    expect(calls).toEqual([])
  })

  it('falls back to every owned name when listStatus is non-zero', () => {
    const { calls, exec } = recordingExec()
    const result = closeOwnedSessions({
      baseName: 'qa-feat',
      listStdout: listFeatClosedLanesOpen,
      listStatus: 1,
      exec,
    })
    expect(result.fallback).toBe(true)
    expect(result.closed).toEqual(ALL_OWNED)
    expectNamedCloses(calls, ALL_OWNED)
  })

  it('falls back to every owned name when list stdout is empty', () => {
    const { calls, exec } = recordingExec()
    const result = closeOwnedSessions({
      baseName: 'qa-feat',
      listStdout: '',
      exec,
    })
    expect(result.fallback).toBe(true)
    expect(result.closed).toEqual(ALL_OWNED)
    expectNamedCloses(calls, ALL_OWNED)
  })

  it('falls back to every owned name when list stdout has no ### Browsers heading', () => {
    const { calls, exec } = recordingExec()
    const result = closeOwnedSessions({
      baseName: 'qa-feat',
      listStdout: '- qa-feat:\n  - status: open\n',
      exec,
    })
    expect(result.fallback).toBe(true)
    expect(result.closed).toEqual(ALL_OWNED)
    expectNamedCloses(calls, ALL_OWNED)
  })
})
