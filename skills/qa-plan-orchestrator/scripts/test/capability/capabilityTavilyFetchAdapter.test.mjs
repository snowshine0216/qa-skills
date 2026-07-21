// Batch 2 decomposition (capabilityFetchRunner.mjs, 555 lines -> split). The
// Tavily discovery adapter extracted verbatim: always writes a raw-excerpt
// artifact (for audit) when the subprocess produced output, but Tavily is
// discovery-only (ADR 0025 §4) — it never becomes a grounding source, so this
// adapter's `tool` is always 'tavily', never one of the grounding tool names.
// No live subprocess: `execFile` is always an injected spawnSync-shaped fake.
// Already characterized indirectly through capabilityFetchRunner.test.mjs's
// "tavily attempt" tests (which drive this same code through
// runCapabilityFetch, unchanged and still passing); this file adds direct
// coverage through the new module's own public export surface.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { runTavilyAdapter } from '../../lib/capability/capabilityTavilyFetchAdapter.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'tavily-adapter-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

function makeClock() {
  let n = 0
  return () => `2026-07-16T00:00:${String(n++).padStart(2, '0')}.000Z`
}
const nextAttemptId = () => 'att-1'
const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

describe('runTavilyAdapter', () => {
  it('extracts canonical result URLs and writes a raw-excerpt artifact', async () => {
    const md = ['## Sources', '', '- **KB Title**', '  https://community.strategy.com/article/KB1', '  preview text', ''].join('\n')
    const execFile = (command) => (command === 'node' ? { status: 0, stdout: md, stderr: '' } : (() => { throw new Error('unexpected') })())
    const { attempt, urls } = await runTavilyAdapter({
      reference: 'Sorting', execFile, fetchRoot: dir, timeoutMs: 30_000, maxBuffer: 5_242_880, now: makeClock(), nextAttemptId,
    })
    expect(urls).toEqual(['https://community.strategy.com/article/KB1'])
    expect(attempt.tool).toBe('tavily')
    expect(attempt.status).toBe('ok')
    expect(attempt.argv).toEqual(['node', 'skills/tavily-search/scripts/search.mjs', 'Sorting', '--deep', '-n', '10'])
    expect(attempt.artifact).not.toBeNull()
    expect(readFileSync(join(dir, attempt.artifact), 'utf8')).toBe(md)
    expect(attempt.artifact_sha256).toBe(sha256(md))
  })

  it('records "empty" for zero result URLs (still writes the artifact)', async () => {
    const execFile = () => ({ status: 0, stdout: '## Sources\n\n', stderr: '' })
    const { attempt, urls } = await runTavilyAdapter({
      reference: 'Sorting', execFile, fetchRoot: dir, timeoutMs: 30_000, maxBuffer: 5_242_880, now: makeClock(), nextAttemptId,
    })
    expect(urls).toEqual([])
    expect(attempt.status).toBe('empty')
  })

  it('records "error" with no result URLs and no artifact on a nonzero exit', async () => {
    const execFile = () => ({ status: 1, stdout: '', stderr: 'Missing TAVILY_API_KEY environment variable' })
    const { attempt, urls } = await runTavilyAdapter({
      reference: 'Sorting', execFile, fetchRoot: dir, timeoutMs: 30_000, maxBuffer: 5_242_880, now: makeClock(), nextAttemptId,
    })
    expect(urls).toEqual([])
    expect(attempt.status).toBe('error')
    expect(attempt.artifact).toBeNull()
  })

  // Tavily cwd bug (capability-evidence-acquisition plan, Step 1): the
  // subprocess argv carries a RELATIVE script path, which node.js resolves
  // against the child process's cwd. This pins that execFile always receives
  // cwd set to the repo root, so the relative path resolves regardless of the
  // caller's own process.cwd().
  it('invokes execFile with cwd set to the repo root', async () => {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '../../../..')
    const seenOptions = []
    const execFile = (command, args, options) => {
      seenOptions.push(options)
      return { status: 0, stdout: '## Sources\n\n', stderr: '' }
    }
    await runTavilyAdapter({
      reference: 'Sorting', execFile, fetchRoot: dir, timeoutMs: 30_000, maxBuffer: 5_242_880, now: makeClock(), nextAttemptId,
    })
    expect(seenOptions).toHaveLength(1)
    expect(seenOptions[0]).toMatchObject({ cwd: repoRoot })
  })
})
