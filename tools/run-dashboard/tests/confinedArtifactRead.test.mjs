// Descriptor-confined artifact reads: the dashboard must open with no-follow
// and serve bytes from THAT descriptor. A path-level realpath then a later
// readFileSync is a TOCTOU window — a concurrent swap to an outside symlink
// would serve /etc. These tests pin the fd, not the path string.
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  closeOpenedArtifact,
  openConfinedArtifact,
  readConfinedArtifact,
  readOpenedArtifact,
} from '../confinedArtifactRead.mjs'

const dirs = []
const makeRun = () => {
  const dir = mkdtempSync(join(tmpdir(), 'confined-artifact-'))
  dirs.push(dir)
  return dir
}

afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('openConfinedArtifact — no-follow descriptor read', () => {
  it('reads the opened descriptor after the path is swapped to an outside symlink, and a fresh open refuses', () => {
    const runDir = makeRun()
    const requested = 'note.txt'
    writeFileSync(join(runDir, requested), 'in-run-bytes')

    const opened = openConfinedArtifact({ runDir, requested })
    expect(opened.ok).toBe(true)

    rmSync(join(runDir, requested))
    symlinkSync('/etc/hosts', join(runDir, requested))

    try {
      expect(readOpenedArtifact(opened).toString('utf8')).toBe('in-run-bytes')
    } finally {
      closeOpenedArtifact(opened)
    }

    const again = openConfinedArtifact({ runDir, requested })
    expect(again.ok).toBe(false)
    expect(again.reason).toBe('outside')
  })

  it('refuses an in-run symlink to an outside file as outside, not missing', () => {
    const runDir = makeRun()
    symlinkSync('/etc/hosts', join(runDir, 'escape.md'))
    const opened = openConfinedArtifact({ runDir, requested: 'escape.md' })
    expect(opened.ok).toBe(false)
    expect(opened.reason).toBe('outside')
  })

  it('refuses a traversal whose parent is not on disk as outside, not missing', () => {
    const runDir = makeRun()
    const opened = openConfinedArtifact({ runDir, requested: '../../../../etc/passwd' })
    expect(opened.ok).toBe(false)
    expect(opened.reason).toBe('outside')
  })
})

describe('readConfinedArtifact — open, verify, read, close', () => {
  it('returns the in-run bytes from the confined descriptor', () => {
    const runDir = makeRun()
    writeFileSync(join(runDir, 'note.txt'), 'in-run-bytes')
    const result = readConfinedArtifact({ runDir, requested: 'note.txt' })
    expect(result).toMatchObject({ ok: true, size: 12 })
    expect(result.bytes.toString('utf8')).toBe('in-run-bytes')
  })
})
