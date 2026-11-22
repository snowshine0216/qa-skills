import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readCandidate, walkFiles } from '../../../lib/readers/shared/files.mjs'

describe('readCandidate (SEC-L2)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hs-candidate-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('reads a regular file and hashes it', () => {
    writeFileSync(join(dir, 'a.json'), '{}')
    expect(readCandidate(join(dir, 'a.json'))).toMatchObject({ text: '{}', hash: expect.stringMatching(/^sha256:[0-9a-f]{64}$/) })
  })

  it('refuses a symlink (it may point outside ~/Work/qa-runs)', () => {
    writeFileSync(join(dir, 'secret'), 'token')
    symlinkSync(join(dir, 'secret'), join(dir, 'link.json'))
    expect(() => readCandidate(join(dir, 'link.json'))).toThrow('CANDIDATE_NOT_REGULAR')
  })

  it('refuses a file over the size cap', () => {
    writeFileSync(join(dir, 'big.json'), 'x'.repeat(2048))
    expect(() => readCandidate(join(dir, 'big.json'), { maxBytes: 1024 })).toThrow('CANDIDATE_TOO_LARGE')
  })
})

describe('walkFiles', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hs-walk-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('lists regular files relative to the root, skipping symlinks and node_modules', () => {
    mkdirSync(join(dir, 'run', 'node_modules'), { recursive: true })
    writeFileSync(join(dir, 'run', 'a.json'), '{}')
    writeFileSync(join(dir, 'run', 'node_modules', 'b.json'), '{}')
    symlinkSync(join(dir, 'run', 'a.json'), join(dir, 'link.json'))
    expect(walkFiles(dir)).toEqual([join('run', 'a.json')])
  })
})
