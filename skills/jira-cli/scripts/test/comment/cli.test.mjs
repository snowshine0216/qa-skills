import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(TEST_DIR, '../../build-comment-payload.sh')
const FIXTURE = resolve(TEST_DIR, 'fixtures/evidence.json')
const REPO_ROOT = resolve(TEST_DIR, '../../../../../')
const dirs = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function run(args, extra = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    cwd: REPO_ROOT,
    timeout: 10_000,
    ...extra,
  })
}

describe('build-comment-payload.sh', () => {
  it('prints a mention span, panel-success, and data-width-type from the fixture', () => {
    const result = run([FIXTURE])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('data-type="mention"')
    expect(result.stdout).toContain('data-type="panel-success"')
    expect(result.stdout).toContain('data-width-type="percentage"')
  })

  it('writes the same fragment when an output path is given', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jira-comment-'))
    dirs.push(dir)
    const output = join(dir, 'comment.html')
    const result = run([FIXTURE, output])
    expect(result.status).toBe(0)
    const html = readFileSync(output, 'utf8')
    expect(html).toContain('data-type="mention"')
    expect(html).toContain('data-type="panel-success"')
    expect(html).toContain('data-width-type="percentage"')
  })

  it('exits 1 with usage when invoked with no args', () => {
    const result = run([])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/Usage:/)
  })

  it('accepts an empty to list and prints no mention or greeting', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jira-comment-'))
    dirs.push(dir)
    const input = join(dir, 'no-tags.json')
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'))
    writeFileSync(input, JSON.stringify({ ...fixture, to: [], cc: [] }))
    const result = run([input])
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(result.stdout).not.toContain('data-type="mention"')
    expect(result.stdout).not.toMatch(/Hi\s*,/)
    expect(result.stdout).toContain('<p>validation completed on 2026-10-28.</p>')
    expect(result.stdout).toContain('data-type="panel-success"')
  })

  it('still exits 1 when to is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jira-comment-'))
    dirs.push(dir)
    const input = join(dir, 'no-to.json')
    const { to: _to, ...fixture } = JSON.parse(readFileSync(FIXTURE, 'utf8'))
    writeFileSync(input, JSON.stringify(fixture))
    const result = run([input])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/to/)
  })

  it('drains stdout larger than 64KiB including the last row', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jira-comment-'))
    dirs.push(dir)
    const input = join(dir, 'large.json')
    const lastMarker = 'LAST-ROW-MARKER-1999'
    const rows = Array.from({ length: 2000 }, (_, index) => [
      `row-${String(index).padStart(4, '0')}-${'x'.repeat(28)}`,
      index === 1999 ? lastMarker : `cell-${String(index).padStart(4, '0')}-${'y'.repeat(28)}`,
    ])
    writeFileSync(input, JSON.stringify({
      to: [{
        id: '557058:b64c7bdb-467c-45c2-b768-25e219dec3cc',
        name: 'Mengya Peng',
      }],
      opening: 'large table drain check.',
      verdict: {
        tone: 'success',
        status: { text: 'Pass', color: 'green' },
        summary: 'drain',
      },
      contextParagraphs: [],
      tables: [{ heading: 'Drain', headers: ['A', 'B'], rows }],
      screenshots: [],
    }))
    const result = run([input], { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 })
    expect(result.status).toBe(0)
    expect(result.stdout.length).toBeGreaterThan(64 * 1024)
    expect(result.stdout).toContain(lastMarker)
  })
})
