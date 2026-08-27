import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { forcePromotionClass } from '../forcePromotion.mjs'
import { readHeadFile } from '../gitStaging.mjs'

const GIT_TIMEOUT_MS = 4_000

const finding = (overrides = {}) => ({
  finding: 'ordinary finding',
  snippet: 'ordinary snippet',
  why: 'ordinary why',
  proposed_destination: 'domain-skills/library/topic.md',
  evidence: 'scenario observation',
  ...overrides,
})

describe('forcePromotionClass', () => {
  it.each([
    [
      'iserver-overlay',
      finding({
        finding: 'INTELLIGENCE SERVER IS NOT CONNECTED overlay remains visible.',
        snippet: 'Inspect #loginForm before retrying.',
      }),
    ],
    [
      'iserver-overlay',
      finding({
        finding: 'Intelligence Server is not connected.',
        why: 'The browser landed on /AUTH/LOGIN.',
      }),
    ],
    [
      'dead-spa-paint',
      finding({
        finding: 'An ALREADY-OPEN SPA can stop PAINTING.',
      }),
    ],
    [
      'save-as-folder-reseed',
      finding({
        finding: 'RESEED the folder selector.',
        snippet: 'Open SAVE IN before choosing the destination.',
      }),
    ],
    [
      'save-as-folder-reseed',
      finding({ why: 'The LAST-SAVED FOLDER must be restored before Save As.' }),
    ],
  ])('classifies %s with case-insensitive tokens across finding, snippet, and why', (expected, input) => {
    expect(forcePromotionClass(input)).toBe(expected)
  })

  it.each([
    finding({ finding: 'Intelligence Server is not connected.', snippet: 'Retry login.' }),
    finding({ finding: 'Already-open SPA remains available.', why: 'Rendering resumes.' }),
    finding({ finding: 'SPA stopped painting.', snippet: 'Reopen it.' }),
    finding({ finding: 'Reseed the folder selector.', snippet: 'Choose a location.' }),
    finding({ finding: 'Use Save In.', snippet: 'Choose a location.' }),
    finding({ finding: 'Hidden Prompt Options remain unavailable.', snippet: 'Open Prompt Options.' }),
  ])('rejects partial-token and Prompt Options near misses', (input) => {
    expect(forcePromotionClass(input)).toBeNull()
  })

  it('does not classify from destination or evidence text', () => {
    expect(forcePromotionClass(finding({
      proposed_destination: 'domain-skills/library/last-saved-folder.md',
      evidence: 'Already-open SPA stopped painting.',
    }))).toBeNull()
  })
})

describe('readHeadFile', () => {
  let repo

  beforeEach(async () => {
    repo = await mkdtemp(join(tmpdir(), 'force-head-'))
    execFileSync('git', ['init', '-q'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
    await mkdir(join(repo, 'skills/strategy-test'), { recursive: true })
    await writeFile(join(repo, 'skills/strategy-test/topic.md'), 'HEAD content\n')
    execFileSync('git', ['add', '.'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
    execFileSync('git', ['commit', '-qm', 'fixture'], { cwd: repo, timeout: GIT_TIMEOUT_MS })
  })

  afterEach(async () => rm(repo, { recursive: true, force: true }))

  it('reads committed bytes even when the working tree differs', async () => {
    await writeFile(join(repo, 'skills/strategy-test/topic.md'), 'dirty content\n')
    await expect(readHeadFile({ cwd: repo, path: 'skills/strategy-test/topic.md' }))
      .resolves.toBe('HEAD content\n')
  })

  it('maps a path absent from HEAD to null', async () => {
    await expect(readHeadFile({ cwd: repo, path: 'skills/strategy-test/missing.md' }))
      .resolves.toBeNull()
  })

  it('maps a missing git executable to null through an injectable adapter', async () => {
    const execFile = (_command, _args, _options, callback) => {
      const error = Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' })
      callback(error)
    }
    await expect(readHeadFile({ cwd: repo, path: 'skills/strategy-test/topic.md', execFile }))
      .resolves.toBeNull()
  })
})
