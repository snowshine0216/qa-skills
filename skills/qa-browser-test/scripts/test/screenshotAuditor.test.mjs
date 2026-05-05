import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJson, readJson } from '../../../../lib/json-io.mjs'
import { auditScreenshots } from '../lib/screenshotAuditor.mjs'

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

  it('is a no-op when no strays exist', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(existsSync(join(runDir, '_orphan_screenshots'))).toBe(false)
  })
})
