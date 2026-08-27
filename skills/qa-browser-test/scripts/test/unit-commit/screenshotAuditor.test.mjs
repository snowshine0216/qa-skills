import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJson, readJson } from '../../../../../lib/json-io.mjs'
import { auditScreenshots } from '../../lib/unit-commit/screenshotAuditor.mjs'

function makePng(path) {
  writeFileSync(path, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
}

describe('auditScreenshots', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'sa-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('moves stray <runDir>/*.png into objects/<name>/screenshots/', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    makePng(join(runDir, 'screenshot-001-login.png'))
    makePng(join(runDir, 'step_2_form.png'))
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(existsSync(join(runDir, 'screenshot-001-login.png'))).toBe(false)
    expect(existsSync(join(runDir, 'step_2_form.png'))).toBe(false)
    const moved = readdirSync(join(runDir, 'objects/A/screenshots')).sort()
    expect(moved).toHaveLength(2)
  })

  it('renumbers moved files to continue the unit sequence', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    makePng(join(runDir, 'objects/A/screenshots/001-existing.png'))
    makePng(join(runDir, 'objects/A/screenshots/002-existing.png'))
    makePng(join(runDir, 'screenshot-stray.png'))
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    const moved = readdirSync(join(runDir, 'objects/A/screenshots')).sort()
    expect(moved).toContain('003-stray.png')
  })

  it('leaves exact-basename hop copies in canonical storage and excludes them from moved count', async () => {
    const screenshotsDir = join(runDir, 'objects/A/screenshots')
    mkdirSync(screenshotsDir, { recursive: true })
    makePng(join(screenshotsDir, '017-cited-hop-copy.png'))

    const audit = await auditScreenshots(runDir, { kind: 'object', name: 'A' }, { parallel: true })

    expect(readdirSync(screenshotsDir)).toEqual(['017-cited-hop-copy.png'])
    expect(audit.moved).toBe(0)
  })

  it('parks unattributable strays under _orphan_screenshots/<isoTimestamp>/ when no currentUnit', async () => {
    makePng(join(runDir, 'orphan-1.png'))
    await auditScreenshots(runDir, null)
    expect(existsSync(join(runDir, 'orphan-1.png'))).toBe(false)
    const orphanRoot = join(runDir, '_orphan_screenshots')
    const orphanDirs = readdirSync(orphanRoot)
    expect(orphanDirs).toHaveLength(1)
    const inside = readdirSync(join(orphanRoot, orphanDirs[0]))
    expect(inside).toContain('orphan-1.png')
  })

  it('rewrites result.json.errors[].screenshot paths after a move', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    makePng(join(runDir, 'screenshot-error.png'))
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A',
      status: 'failed',
      errors: [{ component: 'x', code: 'E', message: 'm', screenshot: 'screenshot-error.png', captured_at: '2026-05-04T00:00:00Z' }],
    })
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    const result = await readJson(join(runDir, 'objects/A/result.json'))
    expect(result.errors[0].screenshot).toMatch(/^objects\/A\/screenshots\/\d{3}-/)
  })

  it('rewrites screenshots from caller-admitted result bytes instead of stale canonical bytes', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    makePng(join(runDir, 'screenshot-error.png'))
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A', status: 'failed', observations: ['abandoned-generation-1'],
      errors: [{ code: 'E', message: 'stale', screenshot: 'screenshot-error.png' }],
    })
    const admittedResult = {
      object_name: 'A', status: 'ready', observations: ['generation-2'],
      errors: [{ code: 'E', message: 'current', screenshot: 'screenshot-error.png' }],
    }

    const audit = await auditScreenshots(
      runDir,
      { kind: 'object', name: 'A' },
      { parallel: true, admittedResult },
    )

    expect(audit.result.observations).toEqual(['generation-2'])
    expect(audit.result.errors[0]).toMatchObject({
      message: 'current', screenshot: expect.stringMatching(/^objects\/A\/screenshots\/\d{3}-/),
    })
  })

  it('is a no-op when no strays exist', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(existsSync(join(runDir, '_orphan_screenshots'))).toBe(false)
  })

  it('propagates malformed result JSON instead of silently discarding the rewrite failure', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/result.json'), '{invalid')

    await expect(auditScreenshots(runDir, { kind: 'object', name: 'A' }))
      .rejects.toThrow(SyntaxError)
  })
})

describe('auditScreenshots — repo-root stray sweep', () => {
  let runDir, repoRoot
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'sa-rr-'))
    repoRoot = mkdtempSync(join(tmpdir(), 'repo-'))
    process.env.QA_STRATEGY_TEST_REPO_ROOT = repoRoot
  })
  afterEach(() => {
    delete process.env.QA_STRATEGY_TEST_REPO_ROOT
    rmSync(runDir, { recursive: true, force: true })
    rmSync(repoRoot, { recursive: true, force: true })
  })

  it('moves allow-listed PNG files from repo root into unit screenshots folder', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    // allowed file patterns: 001-*.png, s25-001-*.png, scenario15-*.png, scenario-44-*.png
    writeFileSync(join(repoRoot, '001-login.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    writeFileSync(join(repoRoot, 's25-001-leafnode.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(existsSync(join(repoRoot, '001-login.png'))).toBe(false)
    expect(existsSync(join(repoRoot, 's25-001-leafnode.png'))).toBe(false)
    const moved = readdirSync(join(runDir, 'objects/A/screenshots'))
    expect(moved.length).toBeGreaterThanOrEqual(2)
  })

  it('moves allow-listed directories from repo root into unit screenshots folder', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    // allowed dir patterns: .shots-*, .tmp-screenshots*, .screenshots
    const shotsDir = join(repoRoot, '.shots-s102')
    mkdirSync(shotsDir, { recursive: true })
    writeFileSync(join(shotsDir, 'pic.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    const tmpDir = join(repoRoot, '.tmp-screenshots-23')
    mkdirSync(tmpDir, { recursive: true })
    writeFileSync(join(tmpDir, 'pic2.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(existsSync(shotsDir)).toBe(false)
    expect(existsSync(tmpDir)).toBe(false)
  })

  it('does not move non-allow-listed items from repo root', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    writeFileSync(join(repoRoot, 'README.md'), '# readme')
    mkdirSync(join(repoRoot, 'src'), { recursive: true })
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(existsSync(join(repoRoot, 'README.md'))).toBe(true)
    expect(existsSync(join(repoRoot, 'src'))).toBe(true)
  })

  it('skips non-PNG files inside allow-listed directories', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    const shotsDir = join(repoRoot, '.shots-mixed')
    mkdirSync(shotsDir, { recursive: true })
    writeFileSync(join(shotsDir, 'real.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    writeFileSync(join(shotsDir, 'metadata.json'), '{}')
    writeFileSync(join(shotsDir, 'log.txt'), 'log')
    mkdirSync(join(shotsDir, 'nested'), { recursive: true })
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    // non-PNG files must stay untouched (dir may be removed but files should not have moved)
    const screenshotsMoved = readdirSync(join(runDir, 'objects/A/screenshots'))
    expect(screenshotsMoved).toHaveLength(1)
    expect(screenshotsMoved[0]).toMatch(/\.png$/i)
  })

  it('includes repo-root swept files in the moved count', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    writeFileSync(join(repoRoot, '001-login.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    writeFileSync(join(repoRoot, 's25-step.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    const result = await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(result.moved).toBeGreaterThanOrEqual(2)
  })

  it('skips repo-root sweep when repo root equals runDir', async () => {
    process.env.QA_STRATEGY_TEST_REPO_ROOT = runDir
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    // should not error or recurse
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
  })

  it('is a no-op when repo root does not exist', async () => {
    process.env.QA_STRATEGY_TEST_REPO_ROOT = '/nonexistent-tmp-dir-9999'
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    await expect(auditScreenshots(runDir, { kind: 'object', name: 'A' })).resolves.toBeDefined()
  })
})

describe('auditScreenshots — parallel flag disables the repo-root sweep (Plan C)', () => {
  it('with { parallel: true } it does NOT sweep allow-listed repo-root strays', async () => {
    // runDir is a child of a fake repo root that has an allow-listed stray PNG.
    const repoRoot = mkdtempSync(join(tmpdir(), 'repo-'))
    const runDir = join(repoRoot, 'output', 'qa-browser-test', 'R')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(repoRoot, '001-stray.png'), 'x') // allow-listed repo-root stray
    const before = readdirSync(repoRoot).filter((f) => f.endsWith('.png'))
    expect(before).toContain('001-stray.png')
    await auditScreenshots(runDir, { kind: 'scenario', name: 'scenario-01' }, { parallel: true })
    const after = readdirSync(repoRoot).filter((f) => f.endsWith('.png'))
    expect(after).toContain('001-stray.png') // NOT swept under parallel
    rmSync(repoRoot, { recursive: true, force: true })
  })
})
