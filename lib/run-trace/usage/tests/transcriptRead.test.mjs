// Integration tests for the capped, no-follow transcript reader and its per-file usage cache (real temp folders).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseAssistantUsage } from '../assistantUsage.mjs'
import { readTranscriptUsage } from '../transcriptRead.mjs'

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
const read = () => readTranscriptUsage(transcript(), { cacheDir, parse: parseAssistantUsage })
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
    expect(readTranscriptUsage(transcript(), { parse: parseAssistantUsage })).toHaveLength(1)
  })

  it('refuses a symlink (TRANSCRIPT_SYMLINK) and a file over the cap (TRANSCRIPT_TOO_LARGE)', () => {
    writeFileSync(join(tmp, 'real.jsonl'), `${line('m1', 5)}\n`)
    symlinkSync(join(tmp, 'real.jsonl'), transcript())
    expect(read).toThrow(expect.objectContaining({ code: 'TRANSCRIPT_SYMLINK' }))
    const big = join(tmp, 'big.jsonl')
    writeFileSync(big, `${line('m1', 5)}\n`)
    expect(() => readTranscriptUsage(big, { cacheDir, parse: parseAssistantUsage, maxBytes: 10 })).toThrow(expect.objectContaining({ code: 'TRANSCRIPT_TOO_LARGE' }))
  })
})
