import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { countLines, isGuardedPath, evaluate } from '../enforce-line-limit.mjs'
// The measured `node` child bound. Missed by the skills/+bin/ bounding pass
// because this file is under neither root — which is the whole reason
// lib/tests/unbounded-exec.test.mjs walks every `.test.mjs` instead.
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const HOOK = fileURLToPath(new URL('../enforce-line-limit.mjs', import.meta.url))
const GUARDED = 'skills/strategy-test/domain-skills/library/foo.md'

describe('countLines', () => {
  it('counts visible lines (wc -l semantics for newline-terminated files)', () => {
    expect(countLines('')).toBe(0)
    expect(countLines('a')).toBe(1)
    expect(countLines('a\n')).toBe(1)
    expect(countLines('a\nb\n')).toBe(2)
    expect(countLines('a\nb')).toBe(2)
    expect(countLines('a\nb\nc\n')).toBe(3)
  })
})

describe('isGuardedPath', () => {
  it('matches .md files under the domain-skills prefix, anywhere in the path', () => {
    expect(isGuardedPath(`/repo/${GUARDED}`)).toBe(true)
    expect(isGuardedPath(`/any/tmp/${GUARDED}`)).toBe(true)
  })
  it('rejects non-md files and paths outside the prefix', () => {
    expect(isGuardedPath('/repo/skills/strategy-test/domain-skills/library/foo.txt')).toBe(false)
    expect(isGuardedPath('/repo/skills/other/bar.md')).toBe(false)
    expect(isGuardedPath('')).toBe(false)
    expect(isGuardedPath(undefined)).toBe(false)
  })
})

describe('evaluate', () => {
  it('is not applicable for non-guarded paths', () => {
    const r = evaluate({ filePath: '/repo/skills/other/bar.md', content: 'x\n'.repeat(999), limit: 250 })
    expect(r.applicable).toBe(false)
    expect(r.ok).toBe(true)
  })
  it('passes when at or under the limit', () => {
    const r = evaluate({ filePath: `/repo/${GUARDED}`, content: 'x\n'.repeat(250), limit: 250 })
    expect(r.applicable).toBe(true)
    expect(r.ok).toBe(true)
    expect(r.lineCount).toBe(250)
  })
  it('fails when over the limit', () => {
    const r = evaluate({ filePath: `/repo/${GUARDED}`, content: 'x\n'.repeat(251), limit: 250 })
    expect(r.applicable).toBe(true)
    expect(r.ok).toBe(false)
    expect(r.lineCount).toBe(251)
  })
})

describe('hook subprocess (main guard)', () => {
  const run = (payload, env = {}) =>
    spawnSync(process.execPath, [HOOK], {
      input: JSON.stringify(payload),
      encoding: 'utf8',
      env: { ...process.env, ...env },
      timeout: NODE_TIMEOUT_MS,
    })

  const mkfile = (lines) => {
    const dir = mkdtempSync(join(tmpdir(), 'linelimit-'))
    const nested = join(dir, 'skills/strategy-test/domain-skills/library')
    mkdirSync(nested, { recursive: true })
    const fp = join(nested, 'big.md')
    writeFileSync(fp, 'x\n'.repeat(lines))
    return fp
  }

  it('exits 0 for a guarded file under the limit', () => {
    const fp = mkfile(10)
    const r = run({ tool_name: 'Write', tool_input: { file_path: fp } })
    expect(r.status).toBe(0)
  })

  it('exits 2 with a message for a guarded file over the limit', () => {
    const fp = mkfile(300)
    const r = run({ tool_name: 'Write', tool_input: { file_path: fp } })
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/250/)
    expect(r.stderr).toMatch(/big\.md/)
  })

  it('respects the QA_DOMAIN_SKILLS_MAX_LINES override', () => {
    const fp = mkfile(10)
    const r = run({ tool_name: 'Write', tool_input: { file_path: fp } }, { QA_DOMAIN_SKILLS_MAX_LINES: '5' })
    expect(r.status).toBe(2)
  })

  it('exits 0 (not applicable) for a non-guarded path', () => {
    const r = run({ tool_name: 'Write', tool_input: { file_path: '/tmp/whatever/notes.md' } })
    expect(r.status).toBe(0)
  })

  it('exits 0 when there is no file_path', () => {
    const r = run({ tool_name: 'Bash', tool_input: { command: 'ls' } })
    expect(r.status).toBe(0)
  })

  it('exits 0 on malformed stdin (never blocks on its own error)', () => {
    const r = spawnSync(process.execPath, [HOOK], {
      input: 'not json', encoding: 'utf8', env: process.env, timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)
  })
})
