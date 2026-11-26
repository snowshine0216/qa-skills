import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publishCopy } from '../../lib/render/publish.mjs'
import { DEFAULT_PUBLISH_DIR, laterOwnerReason, priorName, publishDir, publishName } from '../../lib/render/publishTarget.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

describe('publishTarget (pure)', () => {
  const profile = (dir) => ({ id: 'afternoon', publish: { copy: true, ...(dir ? { dir } : {}) } })

  it('defaults to ~/Work/qa-runs/review-html, ~ expanded', () => {
    expect(DEFAULT_PUBLISH_DIR).toBe('~/Work/qa-runs/review-html')
    expect(publishDir({ env: {}, profile: profile(), home: '/Users/u' })).toBe('/Users/u/Work/qa-runs/review-html')
  })

  it('uses profile publish.dir, and AUTOMATION_REVIEW_PUBLISH_DIR over both', () => {
    expect(publishDir({ env: {}, profile: profile('~/pub'), home: '/Users/u' })).toBe('/Users/u/pub')
    expect(publishDir({ env: { AUTOMATION_REVIEW_PUBLISH_DIR: '/tmp/p' }, profile: profile('~/pub'), home: '/Users/u' })).toBe('/tmp/p')
    expect(publishDir({ env: { AUTOMATION_REVIEW_PUBLISH_DIR: '' }, profile: profile(), home: '/Users/u' })).toBe('/Users/u/Work/qa-runs/review-html')
  })

  it('names the copy areview-<profile>-<reviewDate>.html and a prior …-<sha8>.prior.html', () => {
    expect(publishName('afternoon', '2026-11-18')).toBe('areview-afternoon-2026-11-18.html')
    expect(priorName('afternoon', '2026-11-18', 'abcdef0123456789')).toBe('areview-afternoon-2026-11-18-abcdef01.prior.html')
  })
})

describe('laterOwnerReason (pure, #1265/#1266)', () => {
  const run = { runId: 'x:2026-11-24', reviewDate: '2026-11-24' }

  it('names the later run of the same date that owns the publish copy', () => {
    expect(laterOwnerReason(run, 'x:2026-11-24-2')).toBe('a later run of 2026-11-24 owns the publish copy (x:2026-11-24-2)')
  })

  it('is null when the run is the newest of its date, or no newest run is known', () => {
    expect(laterOwnerReason(run, 'x:2026-11-24')).toBeNull()
    expect(laterOwnerReason(run, null)).toBeNull()
  })
})

describe('publishCopy (temp dirs)', () => {
  let root
  let runDir
  let dir
  const HTML = '<!DOCTYPE html><p>new page</p>\n'
  const target = () => join(dir, 'areview-afternoon-2026-11-18.html')
  const copy = () => publishCopy({ runDir, dir, profileId: 'afternoon', reviewDate: '2026-11-18' })

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-publish-')))
    runDir = join(root, 'run')
    dir = join(root, 'pub', 'nested')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'report.html'), HTML)
    writeFileSync(join(runDir, 'report.sha256'), `${sha256(HTML)}  report.html\n`)
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('a new file: creates the folder, writes the copy, verifies its sha256 → written', async () => {
    const out = await copy()
    expect(out).toEqual({ ok: true, path: target(), sha256: sha256(HTML), action: 'written', prior: null })
    expect(readFileSync(target(), 'utf8')).toBe(HTML)
    expect(readdirSync(dir)).toEqual(['areview-afternoon-2026-11-18.html'])
  })

  it('an identical existing file: no-op (unchanged), the file untouched', async () => {
    await copy()
    const before = statSync(target()).mtimeMs
    await new Promise((r) => setTimeout(r, 20))
    expect(await copy()).toEqual({ ok: true, path: target(), sha256: sha256(HTML), action: 'unchanged', prior: null })
    expect(statSync(target()).mtimeMs).toBe(before)
    expect(readdirSync(dir)).toEqual(['areview-afternoon-2026-11-18.html'])
  })

  it('a different existing file: kept as …-<sha8>.prior.html first, then replaced', async () => {
    const OLD = '<p>owner edited page</p>'
    mkdirSync(dir, { recursive: true })
    writeFileSync(target(), OLD)
    const prior = join(dir, `areview-afternoon-2026-11-18-${sha256(OLD).slice(0, 8)}.prior.html`)
    expect(await copy()).toEqual({ ok: true, path: target(), sha256: sha256(HTML), action: 'replaced', prior })
    expect(readFileSync(prior, 'utf8')).toBe(OLD)
    expect(readFileSync(target(), 'utf8')).toBe(HTML)
  })

  it('a checksum mismatch after the copy (report.sha256 disagrees) → ok false, action failed, a clear error', async () => {
    writeFileSync(join(runDir, 'report.sha256'), `${'0'.repeat(64)}  report.html\n`)
    const out = await copy()
    expect(out).toMatchObject({ ok: false, action: 'failed', path: target(), sha256: sha256(HTML), expected: '0'.repeat(64) })
    expect(out.error).toMatch(/sha256 mismatch: the published copy .* does not match report\.sha256/)
  })

  it('no report.sha256 → ok false, nothing written', async () => {
    rmSync(join(runDir, 'report.sha256'))
    const out = await copy()
    expect(out).toMatchObject({ ok: false, action: 'failed', error: expect.stringMatching(/report\.sha256 missing or unreadable/) })
    expect(existsSync(target())).toBe(false)
  })
})
