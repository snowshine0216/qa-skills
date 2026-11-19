import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { writeRendered } from '../../lib/render/write.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const SUMMARY = { kind: 'RunSummary', n: 1 }

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-write-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const read = (name) => readFileSync(join(dir, name), 'utf8')

describe('writeRendered', () => {
  it('writes report.html, report.sha256 and review-summary.json', async () => {
    const out = await writeRendered(dir, { html: '<p>one</p>', summary: SUMMARY })
    expect(out).toEqual({ action: 'written', sha256: sha256('<p>one</p>'), bytes: 10, previous: null })
    expect(read('report.html')).toBe('<p>one</p>')
    expect(read('report.sha256')).toBe(`${sha256('<p>one</p>')}  report.html\n`)
    expect(JSON.parse(read('review-summary.json'))).toEqual(SUMMARY)
  })

  it('moves a different earlier report to versions/report-<sha8>.html first', async () => {
    await writeRendered(dir, { html: '<p>one</p>', summary: SUMMARY })
    const out = await writeRendered(dir, { html: '<p>two</p>', summary: SUMMARY })
    const old = `versions/report-${sha256('<p>one</p>').slice(0, 8)}.html`
    expect(out).toEqual({ action: 'versioned', sha256: sha256('<p>two</p>'), bytes: 10, previous: old })
    expect(read(old)).toBe('<p>one</p>')
    expect(read('report.html')).toBe('<p>two</p>')
    expect(read('report.sha256')).toBe(`${sha256('<p>two</p>')}  report.html\n`)
  })

  it('is a no-op for identical content', async () => {
    await writeRendered(dir, { html: '<p>one</p>', summary: SUMMARY })
    const before = statSync(join(dir, 'report.html')).mtimeMs
    const out = await writeRendered(dir, { html: '<p>one</p>', summary: { ...SUMMARY, n: 2 } })
    expect(out).toEqual({ action: 'unchanged', sha256: sha256('<p>one</p>'), bytes: 10, previous: null })
    expect(statSync(join(dir, 'report.html')).mtimeMs).toBe(before)
    expect(JSON.parse(read('review-summary.json')).n).toBe(1)
    expect(existsSync(join(dir, 'versions'))).toBe(false)
    expect(readdirSync(dir).filter((n) => n.endsWith('.tmp'))).toEqual([])
  })
})
