// Integration tests for the capped, no-follow transcript reader and its per-file usage cache (real temp folders).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readTranscriptActivity, readTranscriptUsage } from '../transcriptRead.mjs'

let tmp
let cacheDir
beforeEach(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'rt-transcript-')))
  cacheDir = join(tmp, 'cache')
})
afterEach(() => rmSync(tmp, { recursive: true, force: true }))

const line = (mid, output) => JSON.stringify({
  type: 'assistant', timestamp: '2026-11-22T01:00:00.000Z', requestId: `r-${mid}`,
  message: { id: mid, model: 'claude-opus-5-5', content: [{ type: 'text', text: 'secret words' }], usage: { input_tokens: 1, output_tokens: output } },
})
const transcript = () => join(tmp, 'sess.jsonl')
const read = () => readTranscriptUsage(transcript(), { cacheDir })
const cacheFiles = () => readdirSync(join(cacheDir, 'transcripts')).map((f) => join(cacheDir, 'transcripts', f))

describe('readTranscriptUsage', () => {
  it('parses the transcript into usage entries', () => {
    writeFileSync(transcript(), `${line('m1', 5)}\n`)
    expect(read()).toEqual([expect.objectContaining({ model: 'claude-opus-5-5', output: 5 })])
  })

  it('serves an unchanged transcript (same size and mtime) from the cache without parsing it again', () => {
    writeFileSync(transcript(), `${line('m1', 5)}\n`)
    read()
    const [file] = cacheFiles()
    const stored = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ ...stored, entries: stored.entries.map((e) => ({ ...e, output: 999 })) }))
    expect(read()[0].output).toBe(999)
  })

  it('parses again once the transcript changes', () => {
    writeFileSync(transcript(), `${line('m1', 5)}\n`)
    read()
    appendFileSync(transcript(), `${line('m2', 7)}\n`)
    expect(read().map((e) => e.output)).toEqual([5, 7])
  })

  it('caches only numbers, timestamps and model ids: no message text and no path', () => {
    writeFileSync(transcript(), `${line('m1', 5)}\n`)
    read()
    const [file] = cacheFiles()
    const text = readFileSync(file, 'utf8')
    expect(text).not.toContain('secret')
    expect(text).not.toContain(tmp)
    expect(text).not.toContain('sess')
  })

  it('ignores a tampered cache entry that carries text', () => {
    writeFileSync(transcript(), `${line('m1', 5)}\n`)
    read()
    const [file] = cacheFiles()
    const stored = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ ...stored, entries: [{ ...stored.entries[0], model: 'a secret note' }] }))
    expect(read()[0].model).toBe('claude-opus-5-5')
  })

  it('works without a cache dir', () => {
    writeFileSync(transcript(), `${line('m1', 5)}\n`)
    expect(readTranscriptUsage(transcript(), {})).toHaveLength(1)
  })

  it('reads active intervals with the usage, and caches them as numbers only', () => {
    const prompt = JSON.stringify({ type: 'user', timestamp: '2026-11-22T00:59:58.000Z', message: { content: 'secret prompt' } })
    writeFileSync(transcript(), `${prompt}\n${line('m1', 5)}\n`)
    const first = readTranscriptActivity(transcript(), { cacheDir })
    expect(first.intervals).toEqual([{ ts: '2026-11-22T01:00:00.000Z', ms: 2000 }])
    expect(first.usage).toHaveLength(1)
    const [file] = cacheFiles()
    const stored = JSON.parse(readFileSync(file, 'utf8'))
    expect(stored.intervals).toEqual(first.intervals)
    writeFileSync(file, JSON.stringify({ ...stored, intervals: [{ ts: '2026-11-22T01:00:00.000Z', ms: 7 }] }))
    expect(readTranscriptActivity(transcript(), { cacheDir }).intervals[0].ms).toBe(7)
  })

  it('ignores a cache file whose intervals fail the allowlist', () => {
    writeFileSync(transcript(), `${line('m1', 5)}\n`)
    read()
    const [file] = cacheFiles()
    const stored = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ ...stored, intervals: [{ ts: 'a secret note', ms: 1 }] }))
    expect(readTranscriptActivity(transcript(), { cacheDir }).intervals).toEqual([])
    writeFileSync(file, JSON.stringify({ ...stored, intervals: undefined }))
    expect(readTranscriptActivity(transcript(), { cacheDir }).usage).toHaveLength(1)
  })

  it('refuses a symlink (TRANSCRIPT_SYMLINK) and a file over the cap (TRANSCRIPT_TOO_LARGE)', () => {
    writeFileSync(join(tmp, 'real.jsonl'), `${line('m1', 5)}\n`)
    symlinkSync(join(tmp, 'real.jsonl'), transcript())
    expect(read).toThrow(expect.objectContaining({ code: 'TRANSCRIPT_SYMLINK' }))
    const big = join(tmp, 'big.jsonl')
    writeFileSync(big, `${line('m1', 5)}\n`)
    expect(() => readTranscriptUsage(big, { cacheDir, maxBytes: 10 })).toThrow(expect.objectContaining({ code: 'TRANSCRIPT_TOO_LARGE' }))
  })

  describe('api requests (auto-mode A6)', () => {
    const apiRequest = (effort) => JSON.stringify({
      type: 'api-request', timestamp: '2026-11-22T00:59:59.000Z', tail: 'secret prompt',
      params: { model: 'claude-opus-5-5', output_config: { effort } },
    })
    it('reads { ts, model, effort } requests with the usage and caches them without text', () => {
      writeFileSync(transcript(), `${apiRequest('high')}\n${line('m1', 5)}\n`)
      const first = readTranscriptActivity(transcript(), { cacheDir })
      expect(first.requests).toEqual([{ ts: '2026-11-22T00:59:59.000Z', model: 'claude-opus-5-5', effort: 'high' }])
      const [file] = cacheFiles()
      const stored = JSON.parse(readFileSync(file, 'utf8'))
      expect(stored.requests).toEqual(first.requests)
      expect(readFileSync(file, 'utf8')).not.toContain('secret')
      writeFileSync(file, JSON.stringify({ ...stored, requests: [{ ...stored.requests[0], effort: 'max' }] }))
      expect(readTranscriptActivity(transcript(), { cacheDir }).requests[0].effort).toBe('max')
    })
    it('a cache written before requests were kept (schema 2) is parsed again, so effort is not lost', () => {
      writeFileSync(transcript(), `${apiRequest('high')}\n${line('m1', 5)}\n`)
      read()
      const [file] = cacheFiles()
      const { requests: _r, ...stored } = JSON.parse(readFileSync(file, 'utf8'))
      writeFileSync(file, JSON.stringify({ ...stored, schema: 2 }))
      expect(readTranscriptActivity(transcript(), { cacheDir }).requests).toHaveLength(1)
    })
    it('ignores a cache whose requests fail the allowlist', () => {
      writeFileSync(transcript(), `${apiRequest('high')}\n${line('m1', 5)}\n`)
      read()
      const [file] = cacheFiles()
      const stored = JSON.parse(readFileSync(file, 'utf8'))
      writeFileSync(file, JSON.stringify({ ...stored, requests: [{ ...stored.requests[0], effort: 'a secret note' }] }))
      expect(readTranscriptActivity(transcript(), { cacheDir }).requests[0].effort).toBe('high')
    })
  })
})
