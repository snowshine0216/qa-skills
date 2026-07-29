// lib/strategy-test/tests/gitStaging.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  preexistingModifiedFiles,
  stageFile,
  stageDeletion,
} from '../gitStaging.mjs'

const execFileP = promisify(execFile)
// MEASURED, not guessed. An instrumented probe timed every `git` child reached
// through execFileP here: 901ms max IDLE and 1494ms max under SIX concurrent
// full-suite runs across 382 samples (p99 1266ms) — ~2x amplification, against
// 13.4x for a node startup in the same run. 4000 is 2.7x that worst case, so it
// catches a WEDGED git and never a merely slow one.
//
// The bound is declared per file rather than imported because the gate resolves
// constants only within the file it is reading — an imported bound would read as
// unresolvable and the whole file would go unchecked.
// Derivation: docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000


async function initRepo(cwd) {
  await execFileP('git', ['init', '-q'], { cwd, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd, timeout: GIT_TIMEOUT_MS })
  await mkdir(join(cwd, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(cwd, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'initial\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd, timeout: GIT_TIMEOUT_MS })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd, timeout: GIT_TIMEOUT_MS })
}

describe('gitStaging', () => {
  let cwd
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), 'st-git-'))
    await initRepo(cwd)
  })
  afterEach(async () => { await rm(cwd, { recursive: true, force: true }) })

  it('preexistingModifiedFiles returns [] for a clean repo', async () => {
    expect(await preexistingModifiedFiles({ cwd })).toEqual([])
  })

  it('returns modified path when a tracked file is edited', async () => {
    await writeFile(join(cwd, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'changed\n', 'utf8')
    expect(await preexistingModifiedFiles({ cwd })).toEqual(['skills/strategy-test/domain-skills/bi-web/README.md'])
  })

  it('returns untracked path', async () => {
    await writeFile(join(cwd, 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md'), 'new\n', 'utf8')
    expect(await preexistingModifiedFiles({ cwd })).toEqual(['skills/strategy-test/domain-skills/bi-web/prompt-editor.md'])
  })

  it('stageFile stages a new file', async () => {
    const path = 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md'
    await writeFile(join(cwd, path), 'new\n', 'utf8')
    await stageFile({ cwd, path })
    const { stdout } = await execFileP('git', ['status', '--porcelain', path], { cwd, timeout: GIT_TIMEOUT_MS })
    expect(stdout.startsWith('A ')).toBe(true)
  })

  it('stageDeletion stages a removal of a tracked file', async () => {
    const path = 'skills/strategy-test/domain-skills/bi-web/README.md'
    await stageDeletion({ cwd, path })
    const { stdout } = await execFileP('git', ['status', '--porcelain', path], { cwd, timeout: GIT_TIMEOUT_MS })
    expect(stdout.startsWith('D ')).toBe(true)
  })
})
