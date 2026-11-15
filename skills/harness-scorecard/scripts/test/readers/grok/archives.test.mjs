import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { extractArchive, parseListingLine, validateEntries } from '../../../lib/readers/grok/archives.mjs'

describe('parseListingLine (pure)', () => {
  it.each([
    ['-rw-r--r--  0 xuyin  staff     1234 Oct 26 10:00 a/b.json', { type: '-', size: 1234 }],
    ['drwxr-xr-x  0 xuyin  staff        0 Oct 26 10:00 a/', { type: 'd', size: 0 }],
    ['lrwxr-xr-x  0 xuyin  staff        0 Oct 26 10:00 a/link -> /etc/passwd', { type: 'l', size: 0 }],
    ['hrw-r--r--  0 xuyin  staff        0 Oct 26 10:00 a/h link to a/b.json', { type: 'h', size: 0 }],
    ['-rw-r--r-- xuyin/staff 1234 2026-10-26 10:00 a/b.json', { type: '-', size: 1234 }],
  ])('%s', (line, expected) => expect(parseListingLine(line)).toEqual(expected))

  it('returns null for a line it cannot parse', () => expect(parseListingLine('garbage')).toBeNull())
})

describe('validateEntries (pure)', () => {
  const ok = { type: '-', size: 10 }
  it.each([
    [['a/b.json'], [ok], { maxBytes: 100 }, []],
    [['/etc/passwd'], [ok], { maxBytes: 100 }, ['ABSOLUTE_PATH:/etc/passwd']],
    [['a/../../evil'], [ok], { maxBytes: 100 }, ['PARENT_SEGMENT:a/../../evil']],
    [['a/link'], [{ type: 'l', size: 0 }], { maxBytes: 100 }, ['FORBIDDEN_TYPE:l:a/link']],
    [['a/h'], [{ type: 'h', size: 0 }], { maxBytes: 100 }, ['FORBIDDEN_TYPE:h:a/h']],
    [['a/big'], [{ type: '-', size: 500 }], { maxBytes: 100 }, ['TOO_LARGE:500>100']],
    [['a/b'], [null], { maxBytes: 100 }, ['UNPARSEABLE_LISTING:a/b']],
    [['a/b', 'a/c'], [ok], { maxBytes: 100 }, ['LISTING_MISMATCH:2!=1']],
  ])('%j', (names, entries, opts, reasons) => {
    expect(validateEntries(names, entries, opts)).toEqual({ ok: reasons.length === 0, reasons })
  })
})

describe('extractArchive (real tar in temp dirs)', () => {
  let dir, out
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hs-archive-')); out = join(dir, 'extracted') })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const makeTgz = (name, files, extra = []) => {
    const src = join(dir, `src-${name}`)
    mkdirSync(src, { recursive: true })
    Object.entries(files).forEach(([path, body]) => { mkdirSync(join(src, path, '..'), { recursive: true }); writeFileSync(join(src, path), body) })
    const archive = join(dir, `${name}.tgz`)
    execFileSync('tar', ['-czf', archive, ...extra, '-C', src, '.'], { timeout: SMALL_BINARY_TIMEOUT_MS })
    return { archive, src }
  }

  it('extracts a normal archive into extracted/<sha256>/ and marks it complete; a second call reuses it', () => {
    const { archive } = makeTgz('ok', { 'day/afternoon-review-2026-10-20-summary.json': '{"date":"2026-10-20"}' })
    const first = extractArchive(archive, { root: out, maxBytes: 1e6 })
    expect(first).toMatchObject({ ok: true, reused: false })
    expect(first.dir.startsWith(join(out, ''))).toBe(true)
    expect(readFileSync(join(first.dir, 'day/afternoon-review-2026-10-20-summary.json'), 'utf8')).toContain('2026-10-20')
    expect(extractArchive(archive, { root: out, maxBytes: 1e6 })).toMatchObject({ ok: true, reused: true, dir: first.dir })
  })

  it('rejects an archive containing a symlink and writes nothing', () => {
    const src = join(dir, 'src-link')
    mkdirSync(src)
    writeFileSync(join(src, 'a.txt'), 'x')
    symlinkSync('/etc/passwd', join(src, 'evil'))
    const archive = join(dir, 'link.tgz')
    execFileSync('tar', ['-czf', archive, '-C', src, '.'], { timeout: SMALL_BINARY_TIMEOUT_MS })
    const result = extractArchive(archive, { root: out, maxBytes: 1e6 })
    expect(result.ok).toBe(false)
    expect(result.reasons.some((r) => r.startsWith('FORBIDDEN_TYPE:l'))).toBe(true)
    expect(existsSync(out) ? readdirSync(out) : []).toEqual([])
  })

  it('rejects an archive with an absolute path entry and writes nothing', () => {
    const victim = join(dir, 'victim.txt')
    writeFileSync(victim, 'original')
    const archive = join(dir, 'abs.tgz')
    execFileSync('tar', ['-czPf', archive, victim], { timeout: SMALL_BINARY_TIMEOUT_MS })
    const result = extractArchive(archive, { root: out, maxBytes: 1e6 })
    expect(result.ok).toBe(false)
    expect(result.reasons.some((r) => r.startsWith('ABSOLUTE_PATH:'))).toBe(true)
    expect(readFileSync(victim, 'utf8')).toBe('original')
  })

  it('rejects an archive with a ../ entry and writes nothing outside the target', () => {
    const { archive } = makeTgz('dotdot', { 'x.txt': 'payload' }, ['-s', ',^\\./x.txt,../escaped.txt,'])
    const result = extractArchive(archive, { root: out, maxBytes: 1e6 })
    expect(result.ok).toBe(false)
    expect(result.reasons.some((r) => r.startsWith('PARENT_SEGMENT:'))).toBe(true)
    expect(existsSync(join(dir, 'escaped.txt'))).toBe(false)
  })

  it('SEC-H1 a crafted owner name cannot fake the size and slip past the cap', () => {
    const { archive } = makeTgz('fakeowner', { 'big.json': 'x'.repeat(50000) }, ['--uname', 'x 1', '--gname', '5'])
    const result = extractArchive(archive, { root: out, maxBytes: 1000 })
    expect(result.ok).toBe(false)
    expect(result.reasons.some((r) => r.startsWith('TOO_LARGE:'))).toBe(true)
  })

  it('SEC-H1 an entry-count cap stops inode floods', () => {
    const files = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`f${i}.json`, '{}']))
    const { archive } = makeTgz('many', files)
    const result = extractArchive(archive, { root: out, maxBytes: 1e6, maxEntries: 10 })
    expect(result.ok).toBe(false)
    expect(result.reasons.some((r) => r.startsWith('TOO_MANY_ENTRIES:'))).toBe(true)
  })

  it('enforces the size cap before writing', () => {
    const { archive } = makeTgz('big', { 'a.json': 'x'.repeat(5000) })
    const result = extractArchive(archive, { root: out, maxBytes: 100 })
    expect(result.ok).toBe(false)
    expect(result.reasons.some((r) => r.startsWith('TOO_LARGE:'))).toBe(true)
  })
})
