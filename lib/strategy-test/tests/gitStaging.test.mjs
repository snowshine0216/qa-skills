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

async function initRepo(cwd) {
  await execFileP('git', ['init', '-q'], { cwd })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd })
  await mkdir(join(cwd, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(cwd, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'initial\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd })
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
    const { stdout } = await execFileP('git', ['status', '--porcelain', path], { cwd })
    expect(stdout.startsWith('A ')).toBe(true)
  })

  it('stageDeletion stages a removal of a tracked file', async () => {
    const path = 'skills/strategy-test/domain-skills/bi-web/README.md'
    await stageDeletion({ cwd, path })
    const { stdout } = await execFileP('git', ['status', '--porcelain', path], { cwd })
    expect(stdout.startsWith('D ')).toBe(true)
  })
})
