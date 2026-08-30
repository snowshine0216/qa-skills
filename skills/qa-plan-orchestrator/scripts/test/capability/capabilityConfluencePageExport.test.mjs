import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { exportConfluencePage, isBlankConfluenceBody } from '../../lib/capability/capabilityConfluencePageExport.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'confluence-export-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

function makeClock() {
  let n = 0
  return () => `2026-07-16T00:00:${String(n++).padStart(2, '0')}.000Z`
}
function makeAttemptIdSequence() {
  let n = 0
  return () => `att-${++n}`
}

const EMPTY_SHA256 = createHash('sha256').update('', 'utf8').digest('hex')

function writingExecFile(body) {
  return (command, args) => {
    if (command === 'confluence' && args[0] === 'export') {
      const destDir = args[args.indexOf('--dest') + 1]
      const filename = args[args.indexOf('--file') + 1]
      mkdirSync(destDir, { recursive: true })
      writeFileSync(join(destDir, filename), body)
      return { status: 0, stdout: '', stderr: '' }
    }
    throw new Error(`unexpected: ${command} ${args.join(' ')}`)
  }
}

describe('isBlankConfluenceBody', () => {
  it('treats null, empty, and whitespace-only markdown as blank', () => {
    expect(isBlankConfluenceBody(null)).toBe(true)
    expect(isBlankConfluenceBody('')).toBe(true)
    expect(isBlankConfluenceBody('   \n\t  ')).toBe(true)
  })

  it('treats a body with any non-whitespace as grounding-eligible', () => {
    expect(isBlankConfluenceBody('# Title\n')).toBe(false)
  })
})

describe('exportConfluencePage — blank bodies are not grounding', () => {
  it('keeps the empty-file sha256 on disk but does not return the body as grounding', async () => {
    const result = await exportConfluencePage({
      pageId: '424242', tool: 'confluence-export', execFile: writingExecFile(''),
      confluenceBin: 'confluence', fetchRoot: dir, timeoutMs: 30_000,
      now: makeClock(), nextAttemptId: makeAttemptIdSequence(),
    })
    expect(result.body).toBeNull()
    expect(result.attempt.status).not.toBe('ok')
    expect(result.attempt.reason).toBe('export-blank')
    expect(result.attempt.artifact_sha256).toBe(EMPTY_SHA256)
    const onDisk = readFileSync(join(dir, result.attempt.artifact))
    expect(createHash('sha256').update(onDisk).digest('hex')).toBe(EMPTY_SHA256)
    expect(createHash('sha256').update(onDisk).digest('hex')).toBe(result.attempt.artifact_sha256)
  })

  it('treats whitespace-only markdown the same way without rewriting the on-disk bytes', async () => {
    const body = '  \n\n\t'
    const result = await exportConfluencePage({
      pageId: '99', tool: 'confluence-candidate', execFile: writingExecFile(body),
      confluenceBin: 'confluence', fetchRoot: dir, timeoutMs: 30_000,
      now: makeClock(), nextAttemptId: makeAttemptIdSequence(),
    })
    expect(result.body).toBeNull()
    expect(result.attempt.status).not.toBe('ok')
    expect(result.attempt.reason).toBe('export-blank')
    const onDisk = readFileSync(join(dir, result.attempt.artifact), 'utf8')
    expect(onDisk).toBe(body)
    expect(result.attempt.artifact_sha256).toBe(createHash('sha256').update(body, 'utf8').digest('hex'))
  })

  it('still returns a non-blank body as ok grounding', async () => {
    const body = '# Sorting\n\nExported body.\n'
    const result = await exportConfluencePage({
      pageId: '424242', tool: 'confluence-export', execFile: writingExecFile(body),
      confluenceBin: 'confluence', fetchRoot: dir, timeoutMs: 30_000,
      now: makeClock(), nextAttemptId: makeAttemptIdSequence(),
    })
    expect(result.body).toBe(body)
    expect(result.attempt.status).toBe('ok')
    expect(result.attempt.reason).toBeNull()
  })
})
