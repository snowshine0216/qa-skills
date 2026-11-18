import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readRunIssueFiles } from '../../../lib/readers/skills/runIssueFiles.mjs'

describe('readRunIssueFiles (real temp folders)', () => {
  let root
  let runDir
  const write = (rel, body) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), body) }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hs-run-issues-'))
    runDir = join(root, 'run')
    mkdirSync(runDir)
  })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  it('is empty when the run has no findings/issues folder', () => {
    expect(readRunIssueFiles(runDir)).toEqual([])
  })

  it('reads I-xx files in id order with their hash, skipping blockers, exclusions and other files', () => {
    write('run/findings/issues/I-10.md', '# I-10: Ten')
    write('run/findings/issues/I-02-python-query.md', '# I-02: Two')
    write('run/findings/issues/B-01.md', '# B-01: Blocker')
    write('run/findings/issues/X-01.md', '# X-01: Excluded')
    write('run/findings/issues/notes.txt', 'n')
    mkdirSync(join(runDir, 'findings/issues/I-99.md'))
    const out = readRunIssueFiles(runDir)
    expect(out.map((f) => [f.id, f.rel, f.text])).toEqual([
      ['I-02', 'findings/issues/I-02-python-query.md', '# I-02: Two'],
      ['I-10', 'findings/issues/I-10.md', '# I-10: Ten'],
    ])
    expect(out[0].hash).toMatch(/^sha256:/)
  })

  it('reads a symlink that stays inside the run folder', () => {
    write('run/audit/I-01.md', '# I-01: Inside')
    mkdirSync(join(runDir, 'findings/issues'), { recursive: true })
    symlinkSync(join(runDir, 'audit/I-01.md'), join(runDir, 'findings/issues/I-01.md'))
    expect(readRunIssueFiles(runDir).map((f) => [f.id, f.text])).toEqual([['I-01', '# I-01: Inside']])
  })

  it('never reads a symlink that leaves the run folder; it is returned as an error', () => {
    write('outside/I-01.md', '# I-01: Outside')
    mkdirSync(join(runDir, 'findings/issues'), { recursive: true })
    symlinkSync(join(root, 'outside/I-01.md'), join(runDir, 'findings/issues/I-01.md'))
    expect(readRunIssueFiles(runDir)).toEqual([{ id: 'I-01', rel: 'findings/issues/I-01.md', error: 'OUTSIDE_RUN_DIR' }])
  })

  it('never lists an issues folder that is a symlink out of the run folder', () => {
    write('outside/issues/I-01.md', '# I-01: Outside')
    mkdirSync(join(runDir, 'findings'))
    symlinkSync(join(root, 'outside/issues'), join(runDir, 'findings/issues'))
    expect(readRunIssueFiles(runDir)).toEqual([])
  })
})
