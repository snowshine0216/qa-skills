import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(TEST_DIR, '../../build-adf.sh')
const MARKDOWN = [
  '## Steps to reproduce',
  '',
  '1. Open the dashboard.',
  '2. Click Share → Subscribe.',
  '',
  '- Expected: Snapshot',
  '- Actual: Email',
  '',
].join('\n')
const dirs = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'build-adf-'))
  dirs.push(dir)
  return dir
}

function run(args, extra = {}) {
  return spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', timeout: 10_000, ...extra })
}

function writeMarkdown() {
  const input = join(tempDir(), 'input.md')
  writeFileSync(input, MARKDOWN)
  return input
}

describe('build-adf.sh', () => {
  it('writes an ADF doc to the output path', () => {
    const input = writeMarkdown()
    const output = join(dirname(input), 'out.json')
    const result = run([input, output])
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    const doc = JSON.parse(readFileSync(output, 'utf8'))
    expect(doc).toMatchObject({ type: 'doc', version: 1 })
    expect(doc.content.map((node) => node.type)).toEqual(['heading', 'orderedList', 'bulletList'])
  })

  it('prints the ADF doc to stdout when no output path is given', () => {
    const result = run([writeMarkdown()])
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout).type).toBe('doc')
  })

  it('works from any working directory, not only the repo root', () => {
    const input = writeMarkdown()
    const result = run([input], { cwd: tempDir() })
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout).content[0].type).toBe('heading')
  })

  it('reads markdown from stdin when the input is "-"', () => {
    const result = run(['-'], { input: MARKDOWN })
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout).content).toHaveLength(3)
  })

  it('exits 1 with usage on missing arguments', () => {
    const result = run([])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Usage: build-adf.sh <input.md> [output.json]')
  })

  it('exits 1 with the error message when the input file does not exist', () => {
    const result = run([join(tempDir(), 'missing.md')])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/ENOENT/)
  })
})
