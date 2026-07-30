import { it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanControlChars, validateContract } from '../lib/validate-plan.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// ─── cleanControlChars ──────────────────────────────────────────────────────

it('clean input: passes through unchanged', () => {
  const input = JSON.stringify({
    errorType: 'xpath_text_mismatch',
    locatorSnippet: "await $('//div').waitForDisplayed()",
    confidence: 0.9,
  }, null, 2)
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe(input)
  expect(count).toBe(0)
})

it('raw 0x0A inside string: replaced with two-char \\n escape', () => {
  const input = '{"locatorSnippet": "foo\nbar"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"locatorSnippet": "foo\\nbar"}')
  expect(count).toBe(1)
})

it('raw 0x0D inside string: replaced with two-char \\r escape', () => {
  const input = '{"rationale": "a\rb"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"rationale": "a\\rb"}')
  expect(count).toBe(1)
})

it('multiple raw newlines in same string: all replaced, count is total', () => {
  const input = '{"locatorSnippet": "line1\nline2\nline3"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"locatorSnippet": "line1\\nline2\\nline3"}')
  expect(count).toBe(2)
})

it('raw 0x08 inside string: replaced with \\b', () => {
  const input = '{"x": "a\x08b"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\bb"}')
  expect(count).toBe(1)
})

it('raw 0x0C inside string: replaced with \\f', () => {
  const input = '{"x": "a\x0Cb"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\fb"}')
  expect(count).toBe(1)
})

it('raw 0x01 inside string: replaced with \\u0001', () => {
  const input = '{"x": "a\x01b"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\u0001b"}')
  expect(count).toBe(1)
})

it('raw 0x09 (tab) inside string: passes through unchanged', () => {
  const input = '{"x": "a\tb"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe(input)
  expect(count).toBe(0)
})

it('raw 0x0A outside any string (pretty-print whitespace): unchanged', () => {
  const input = '{\n  "x": "ok"\n}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe(input)
  expect(count).toBe(0)
})

it('escaped quote inside string does not close the string', () => {
  // Input: {"x": "a\"b\nc"}  — the \" is an escape, the raw \n after it must be cleaned
  const input = '{"x": "a\\"b\nc"}'  // JS source: \\" then literal 0x0A
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\"b\\nc"}')
  expect(count).toBe(1)
})

it('two consecutive backslashes inside string: escape state cancels', () => {
  // Input: {"x": "a\\\nb"}  — \\ is one escape pair, then raw 0x0A is in-string
  const input = '{"x": "a\\\\\nb"}'  // JS: backslash backslash then 0x0A
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\\\\\nb"}')
  expect(count).toBe(1)
})

it('raw 0x0A is escaped only inside the string, not after it closes', () => {
  const input = '{"a": "x\ny",\n"b": "z"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"a": "x\\ny",\n"b": "z"}')
  expect(count).toBe(1)
})

// ─── validateContract ───────────────────────────────────────────────────────

const VALID = {
  errorType: 'x', strategy: 'y', targetFile: 'z',
  locatorSnippet: 'a', oldValue: 'b', newValue: 'c', rationale: 'd',
  confidence: 0.5,
}

it('validateContract: valid plan returns ok=true', () => {
  expect(validateContract(VALID)).toEqual({ ok: true })
})

it('validateContract: missing required field returns error', () => {
  const { errorType, ...rest } = VALID
  const r = validateContract(rest)
  expect(r.ok).toBe(false)
  expect(r.error).toContain('errorType')
})

it('validateContract: non-string string-field returns error', () => {
  const r = validateContract({ ...VALID, locatorSnippet: 42 })
  expect(r.ok).toBe(false)
  expect(r.error).toContain('locatorSnippet')
})

it('validateContract: non-number confidence returns error', () => {
  const r = validateContract({ ...VALID, confidence: '0.5' })
  expect(r.ok).toBe(false)
  expect(r.error).toContain('confidence')
})

// ─── CLI subprocess smoke tests ─────────────────────────────────────────────

const CLI = fileURLToPath(new URL('../lib/validate-plan.mjs', import.meta.url))

function runCli(filePath) {
  return spawnSync(process.execPath, [CLI, filePath], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' })
}

it('CLI: clean input → exit 0, file unchanged in semantics', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'))
  const file = join(dir, 'fix_plan_raw.json')
  const obj = {
    errorType: 'x', strategy: 'y', targetFile: 'z',
    locatorSnippet: 'snippet', oldValue: 'a', newValue: 'b', rationale: 'r',
    confidence: 0.7,
  }
  writeFileSync(file, JSON.stringify(obj, null, 2) + '\n')

  const r = runCli(file)
  expect(r.status).toBe(0)
  expect(r.stderr).toBe('')

  const reparsed = JSON.parse(readFileSync(file, 'utf8'))
  expect(reparsed).toEqual(obj)
  rmSync(dir, { recursive: true, force: true })
})

it('CLI: raw 0x0A in locatorSnippet → exit 0, output round-trips, stderr warns', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'))
  const file = join(dir, 'fix_plan_raw.json')
  // Hand-build invalid JSON with a raw 0x0A inside the locatorSnippet string
  const bad = '{"errorType":"x","strategy":"y","targetFile":"z",' +
              '"locatorSnippet":"line1\nline2",' +
              '"oldValue":"a","newValue":"b","rationale":"r","confidence":0.5}'
  writeFileSync(file, bad)

  const r = runCli(file)
  expect(r.status).toBe(0)
  expect(r.stderr).toContain('re-encoded 1 control char')

  const reparsed = JSON.parse(readFileSync(file, 'utf8'))
  expect(reparsed.locatorSnippet).toBe('line1\nline2')
  rmSync(dir, { recursive: true, force: true })
})

it('CLI: missing required field → exit 1, stderr explains', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'))
  const file = join(dir, 'fix_plan_raw.json')
  writeFileSync(file, JSON.stringify({ errorType: 'x' }))

  const r = runCli(file)
  expect(r.status).toBe(1)
  expect(r.stderr).toContain('contract violation')
  rmSync(dir, { recursive: true, force: true })
})

it('CLI: structurally malformed JSON → exit 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'))
  const file = join(dir, 'fix_plan_raw.json')
  writeFileSync(file, '{"a": 1,}')  // trailing comma

  const r = runCli(file)
  expect(r.status).toBe(1)
  expect(r.stderr).toContain('JSON parse error')
  rmSync(dir, { recursive: true, force: true })
})
