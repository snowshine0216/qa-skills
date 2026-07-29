import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  readJson,
  readJsonOrFailure,
  writeJson,
  fileExists,
  nowIso,
  describeJsonShape,
  describeReadFailure,
  parseJsonNamed,
} from '../json-io.mjs'

describe('json-io', () => {
  describe('nowIso', () => {
    it('returns an ISO 8601 string', () => {
      const result = nowIso()
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    })

    it('returns a time close to now', () => {
      const before = Date.now()
      const result = new Date(nowIso()).getTime()
      const after = Date.now()
      expect(result).toBeGreaterThanOrEqual(before)
      expect(result).toBeLessThanOrEqual(after)
    })
  })

  describe('fileExists', () => {
    it('returns true for an existing file', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'exists.txt')
        await writeJson(filePath, { ok: true })
        expect(await fileExists(filePath)).toBe(true)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('returns false for a non-existent file', async () => {
      expect(await fileExists('/tmp/json-io-test-does-not-exist-12345.json')).toBe(false)
    })
  })

  describe('readJson', () => {
    it('reads and parses a JSON file', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'data.json')
        await writeJson(filePath, { hello: 'world', count: 42 })
        const result = await readJson(filePath)
        expect(result).toEqual({ hello: 'world', count: 42 })
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('returns fallback for non-existent file', async () => {
      const result = await readJson('/tmp/json-io-test-missing-file.json', { default: true })
      expect(result).toEqual({ default: true })
    })

    it('returns null fallback by default', async () => {
      const result = await readJson('/tmp/json-io-test-missing-file-2.json')
      expect(result).toBeNull()
    })

    it('throws on malformed JSON', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'bad.json')
        const { writeFile } = await import('node:fs/promises')
        await writeFile(filePath, '{ not valid json', 'utf8')
        await expect(readJson(filePath)).rejects.toThrow()
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    // BCIN-8194's phase-7 resume halted with a naked
    // `SyntaxError: Unexpected end of JSON input` — no path, no code, no next
    // action, unlike every other halt in that run. `|| ENOENT` guards ABSENCE
    // and nothing else: a file that is present but EMPTY or TRUNCATED reaches
    // JSON.parse and throws where the reader is the only frame that still knows
    // which file it was.
    const writeRaw = async (dir, name, body) => {
      const { writeFile } = await import('node:fs/promises')
      const filePath = join(dir, name)
      await writeFile(filePath, body, 'utf8')
      return filePath
    }

    it('names the file, its size and a code when the JSON is empty', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = await writeRaw(dir, 'empty.json', '')
        await expect(readJson(filePath)).rejects.toMatchObject({ code: 'JSON_PARSE_FAILED' })
        await expect(readJson(filePath)).rejects.toThrow(filePath)
        await expect(readJson(filePath)).rejects.toThrow(/empty/i)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('names the file, its size and a code when the JSON is truncated', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = await writeRaw(dir, 'truncated.json', '{"requirements": [{"id"')
        await expect(readJson(filePath)).rejects.toMatchObject({ code: 'JSON_PARSE_FAILED' })
        await expect(readJson(filePath)).rejects.toThrow(filePath)
        await expect(readJson(filePath)).rejects.toThrow(/23 bytes/)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    // Callers already classify parse failures by `instanceof SyntaxError` — see
    // xfReservoirCategorize's isParseError. Attribution must be ADDED to that
    // error, never swapped for a different type.
    it('still throws a SyntaxError, so existing parse-error classifiers keep working', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = await writeRaw(dir, 'bad2.json', '{ nope')
        await expect(readJson(filePath)).rejects.toBeInstanceOf(SyntaxError)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('keeps ENOENT as the fallback path rather than a parse failure', async () => {
      await expect(readJson('/tmp/json-io-test-missing-file-3.json', 'fallback')).resolves.toBe('fallback')
    })
  })

  // `error.code || error.message` is the repo's idiom and is RIGHT for an fs
  // error. Adding `.code` to the parse error made that idiom print a class label
  // in place of the whole finding, so the two sites reporting on an unreadable
  // run.json said LESS than before this branch. This is the expression they use.
  // Two readers reject a non-object document — reportIo on run.json, indexIo on
  // the durable record — and before this was shared they each carried a private
  // copy of the same one-liner. The cases that matter are the two `typeof` gets
  // wrong, which is the only reason the helper exists.
  describe('describeJsonShape', () => {
    it('names null and an array on their own, not as the object typeof calls them', () => {
      expect(describeJsonShape(null)).toBe('null')
      expect(describeJsonShape([])).toBe('an array')
      expect(describeJsonShape([1, 2])).toBe('an array')
    })

    it('falls through to typeof for everything else', () => {
      expect(describeJsonShape(3)).toBe('number')
      expect(describeJsonShape('x')).toBe('string')
      expect(describeJsonShape(true)).toBe('boolean')
      expect(describeJsonShape({})).toBe('object')
    })
  })

  describe('describeReadFailure', () => {
    it('keeps the code for an fs error, where the code IS the fact', () => {
      expect(describeReadFailure({ code: 'ENOENT', message: 'ENOENT: no such file or directory, open /x' }))
        .toBe('ENOENT')
      expect(describeReadFailure({ code: 'EACCES', message: 'noisy' })).toBe('EACCES')
    })

    it('keeps the message for a parse failure, where the code is only a class label', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const { writeFile } = await import('node:fs/promises')
        const filePath = join(dir, 'truncated.json')
        await writeFile(filePath, '{"a"', 'utf8')
        const failure = await readJson(filePath).catch((error) => error)

        expect(describeReadFailure(failure)).toBe(failure.message)
        expect(describeReadFailure(failure)).toContain(filePath)
        expect(describeReadFailure(failure)).not.toBe('JSON_PARSE_FAILED')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('falls back to the message, then to a literal, rather than printing undefined', () => {
      expect(describeReadFailure({ message: 'boom' })).toBe('boom')
      expect(describeReadFailure(null)).toBe('unknown error')
    })
  })

  // `readJson(...).catch(() => null)` is the shape that throws the attribution
  // away — and swallows EACCES and EISDIR besides, rendering a permissions
  // problem as "no such file". This is what a caller that legitimately wants a
  // fallback should reach for instead: it still degrades, and it still knows why.
  describe('readJsonOrFailure', () => {
    let dir
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'json-io-failure-')) })
    afterEach(() => rmSync(dir, { recursive: true, force: true }))

    it('returns the parsed value and no failure for a readable file', async () => {
      const filePath = join(dir, 'ok.json')
      writeFileSync(filePath, '{"a":1}', 'utf8')

      await expect(readJsonOrFailure(filePath)).resolves.toEqual({ value: { a: 1 }, failure: null })
    })

    it('reports an absent file as the fallback with no failure — absence is not damage', async () => {
      await expect(readJsonOrFailure(join(dir, 'nope.json'))).resolves.toEqual({ value: null, failure: null })
      await expect(readJsonOrFailure(join(dir, 'nope.json'), {})).resolves.toEqual({ value: {}, failure: null })
    })

    it('carries the attributed reason for a truncated file, and still yields the fallback', async () => {
      const filePath = join(dir, 'truncated.json')
      writeFileSync(filePath, '{"a"', 'utf8')

      const { value, failure } = await readJsonOrFailure(filePath, {})
      expect(value).toEqual({})
      expect(failure).toContain(filePath)
      expect(failure).toContain('not parsable JSON')
    })

    it('reports EISDIR rather than swallowing it into "absent"', async () => {
      const filePath = join(dir, 'a-directory.json')
      mkdirSync(filePath)

      await expect(readJsonOrFailure(filePath)).resolves.toEqual({ value: null, failure: 'EISDIR' })
    })
  })

  // A function that exists to replace unattributable errors must not produce
  // one. `Buffer.trim` and `undefined.trim` are both naked TypeErrors.
  describe('parseJsonNamed on content that is not a string', () => {
    it('decodes a Buffer rather than throwing on it', () => {
      expect(parseJsonNamed(Buffer.from('{"a":1}', 'utf8'), '/x/a.json')).toEqual({ a: 1 })
    })

    it('names the caller bug instead of throwing a bare TypeError', () => {
      for (const content of [undefined, null, 42, {}]) {
        const failure = (() => { try { parseJsonNamed(content, '/x/a.json') } catch (error) { return error } })()

        expect(failure, String(content)).toMatchObject({ code: 'JSON_PARSE_FAILED' })
        expect(failure.message).toContain('/x/a.json')
        expect(failure).not.toBeInstanceOf(TypeError)
      }
    })
  })

  describe('writeJsonAtomic', () => {
    it('writes the same content as writeJson', async () => {
      const { writeJsonAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'atomic.json')
        await writeJsonAtomic(filePath, { hello: 'world', count: 42 })
        const result = await readJson(filePath)
        expect(result).toEqual({ hello: 'world', count: 42 })
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('leaves no tmp file on success', async () => {
      const { writeJsonAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'atomic2.json')
        await writeJsonAtomic(filePath, { a: 1 })
        const { readdirSync } = await import('node:fs')
        const files = readdirSync(dir)
        expect(files).toEqual(['atomic2.json'])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('creates parent directories if needed', async () => {
      const { writeJsonAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'nested', 'deep', 'atomic.json')
        await writeJsonAtomic(filePath, { nested: true })
        const result = await readJson(filePath)
        expect(result).toEqual({ nested: true })
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-1 (structural-only): atomic write leaves only the target file on success — no .tmp residue', async () => {
      // NOTE: vitest cannot positively assert `fd.sync()` was called on this ESM
      // namespace import (`fsPromises.open` is not spy-able as a configurable
      // property — vi.spyOn rejects it). So this test verifies the OBSERVABLE
      // post-conditions of the write → fsync → rename sequence: target file
      // exists at the expected path AND no .tmp residue remains in the dir. The
      // actual fsync call is enforced by static reading of json-io.mjs (the
      // `await fd.sync()` line is unconditional inside the try block). If a
      // future refactor removes the fsync call, this test will still pass —
      // that gap is acknowledged here and tracked as a follow-up nit (would
      // require either a subprocess+strace test or a refactor that makes the
      // sync call observable via a wrapper module).
      const { writeJsonAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'fsync.json')
        await writeJsonAtomic(filePath, { ok: true })
        const { readdirSync } = await import('node:fs')
        const files = readdirSync(dir)
        expect(files).toEqual(['fsync.json'])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('writeJson', () => {
    it('writes pretty-printed JSON with trailing newline', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'out.json')
        await writeJson(filePath, { a: 1 })
        const raw = readFileSync(filePath, 'utf8')
        expect(raw).toBe('{\n  "a": 1\n}\n')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('creates parent directories if needed', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'nested', 'deep', 'out.json')
        await writeJson(filePath, { nested: true })
        const result = await readJson(filePath)
        expect(result).toEqual({ nested: true })
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('round-trips complex objects', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const original = {
          stages: { init: { status: 'completed' }, test_plan: { status: 'pending' } },
          scenarios: [{ id: 'scenario-01', title: 'Test login', status: 'pass' }],
          created_at: '2026-04-13T00:00:00.000Z',
        }
        const filePath = join(dir, 'complex.json')
        await writeJson(filePath, original)
        const restored = await readJson(filePath)
        expect(restored).toEqual(original)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('writeFileAtomic', () => {
    it('AC-H-2 + AC-H-6: writes bytes verbatim, replacing existing content', async () => {
      const { writeFileAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'verbatim.md')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(filePath, 'OLD', 'utf8')
        await writeFileAtomic(filePath, '# Hello\n')
        expect(readFileSync(filePath, 'utf8')).toBe('# Hello\n')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-4 + AC-H-7: leaves no *.tmp.* file in target dir on success', async () => {
      const { writeFileAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'clean.md')
        await writeFileAtomic(filePath, 'payload')
        const { readdirSync } = await import('node:fs')
        const files = readdirSync(dir)
        expect(files).toEqual(['clean.md'])
        expect(files.filter(f => f.includes('.tmp.'))).toEqual([])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('creates parent directories if needed', async () => {
      const { writeFileAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'nested', 'deep', 'doc.md')
        await writeFileAtomic(filePath, 'deep')
        expect(readFileSync(filePath, 'utf8')).toBe('deep')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-5: writeFile throws (read-only dir) → target unchanged, no stray *.tmp.*, original error rethrown', async () => {
      // ESM module namespace objects are not configurable so vi.spyOn(fsPromises,'writeFile')
      // is not available. Instead we use a real filesystem scenario: make the directory
      // read-only so that creating the temp file fails with EACCES — a real write error.
      // This exercises the tmpMayExist=true path where writeFile throws before any bytes
      // land, confirming the try/finally cleanup runs (unlink swallows ENOENT) and the
      // original error propagates unchanged.
      const { writeFileAtomic } = await import('../json-io.mjs')
      const { chmodSync, writeFileSync, readdirSync } = await import('node:fs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-fail-'))
      const subDir = join(dir, 'ro')
      const { mkdirSync } = await import('node:fs')
      mkdirSync(subDir)
      const filePath = join(subDir, 'target.md')
      writeFileSync(filePath, 'OLD', 'utf8')
      // Make subDir read-only so the temp file cannot be created there.
      chmodSync(subDir, 0o444)
      try {
        let thrownError = null
        try {
          await writeFileAtomic(filePath, 'NEW')
        } catch (e) {
          thrownError = e
        }
        // (a) original error rethrown.
        expect(thrownError).not.toBeNull()
        expect(thrownError.code).toBe('EACCES')
        // (b) target unchanged — atomicity preserved.
        chmodSync(subDir, 0o755)
        expect(readFileSync(filePath, 'utf8')).toBe('OLD')
        // (c) no *.tmp.* leftover in dir.
        const leftovers = readdirSync(subDir).filter(p => p.includes('.tmp.'))
        expect(leftovers).toEqual([])
      } finally {
        chmodSync(subDir, 0o755)
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('writeFileAtomicExclusive', () => {
    it('creates the file when the target is absent (content + encoding round-trip)', async () => {
      const { writeFileAtomicExclusive } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-excl-'))
      try {
        const filePath = join(dir, 'new.md')
        await writeFileAtomicExclusive(filePath, 'hello exclusive', 'utf8')
        expect(readFileSync(filePath, 'utf8')).toBe('hello exclusive')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('creates parent directories if needed', async () => {
      const { writeFileAtomicExclusive } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-excl-'))
      try {
        const filePath = join(dir, 'nested', 'deep', 'new.md')
        await writeFileAtomicExclusive(filePath, 'deep content')
        expect(readFileSync(filePath, 'utf8')).toBe('deep content')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('target exists with DIFFERENT content -> throws EEXIST, existing bytes untouched', async () => {
      const { writeFileAtomicExclusive } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-excl-'))
      try {
        const filePath = join(dir, 'target.md')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(filePath, 'ORIGINAL', 'utf8')
        let thrownError = null
        try {
          await writeFileAtomicExclusive(filePath, 'DIFFERENT')
        } catch (e) {
          thrownError = e
        }
        expect(thrownError).not.toBeNull()
        expect(thrownError.code).toBe('EEXIST')
        expect(thrownError.message).toContain(filePath)
        expect(readFileSync(filePath, 'utf8')).toBe('ORIGINAL')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('target exists with IDENTICAL content -> still throws EEXIST (no dedupe)', async () => {
      const { writeFileAtomicExclusive } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-excl-'))
      try {
        const filePath = join(dir, 'target.md')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(filePath, 'SAME', 'utf8')
        let thrownError = null
        try {
          await writeFileAtomicExclusive(filePath, 'SAME')
        } catch (e) {
          thrownError = e
        }
        expect(thrownError).not.toBeNull()
        expect(thrownError.code).toBe('EEXIST')
        expect(readFileSync(filePath, 'utf8')).toBe('SAME')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('no temp file left behind in the target dir after success', async () => {
      const { writeFileAtomicExclusive } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-excl-'))
      try {
        const filePath = join(dir, 'clean.md')
        await writeFileAtomicExclusive(filePath, 'payload')
        const { readdirSync } = await import('node:fs')
        const files = readdirSync(dir)
        expect(files).toEqual(['clean.md'])
        expect(files.filter(f => f.includes('.tmp.'))).toEqual([])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('no temp file left behind in the target dir after an EEXIST failure', async () => {
      const { writeFileAtomicExclusive } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-excl-'))
      try {
        const filePath = join(dir, 'target.md')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(filePath, 'ORIGINAL', 'utf8')
        await expect(writeFileAtomicExclusive(filePath, 'DIFFERENT')).rejects.toMatchObject({ code: 'EEXIST' })
        const { readdirSync } = await import('node:fs')
        const files = readdirSync(dir)
        expect(files).toEqual(['target.md'])
        expect(files.filter(f => f.includes('.tmp.'))).toEqual([])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('an injected write failure leaves no target file and no temp residue', async () => {
      // Same real-filesystem technique as writeFileAtomic's AC-H-5 test: ESM module
      // namespace objects are not configurable so vi.spyOn(fsPromises,'writeFile')
      // is not available. Make the directory read-only so temp-file creation fails
      // with a real EACCES before any bytes land.
      const { writeFileAtomicExclusive } = await import('../json-io.mjs')
      const { chmodSync, mkdirSync, readdirSync } = await import('node:fs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-excl-fail-'))
      const subDir = join(dir, 'ro')
      mkdirSync(subDir)
      const filePath = join(subDir, 'target.md')
      chmodSync(subDir, 0o444)
      try {
        let thrownError = null
        try {
          await writeFileAtomicExclusive(filePath, 'NEW')
        } catch (e) {
          thrownError = e
        }
        expect(thrownError).not.toBeNull()
        expect(thrownError.code).toBe('EACCES')
        chmodSync(subDir, 0o755)
        const leftovers = readdirSync(subDir)
        expect(leftovers).toEqual([])
      } finally {
        chmodSync(subDir, 0o755)
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('two concurrent writers racing on an absent target: exactly one wins, the loser gets EEXIST, winner bytes intact', async () => {
      const { writeFileAtomicExclusive } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-excl-race-'))
      try {
        const filePath = join(dir, 'race.md')
        const results = await Promise.allSettled([
          writeFileAtomicExclusive(filePath, 'WRITER_A'.repeat(1000)),
          writeFileAtomicExclusive(filePath, 'WRITER_B'.repeat(1000)),
        ])
        const fulfilled = results.filter(r => r.status === 'fulfilled')
        const rejected = results.filter(r => r.status === 'rejected')
        expect(fulfilled).toHaveLength(1)
        expect(rejected).toHaveLength(1)
        expect(rejected[0].reason.code).toBe('EEXIST')
        const onDisk = readFileSync(filePath, 'utf8')
        expect([('WRITER_A'.repeat(1000)), ('WRITER_B'.repeat(1000))]).toContain(onDisk)
        const { readdirSync } = await import('node:fs')
        expect(readdirSync(dir).filter(f => f.includes('.tmp.'))).toEqual([])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('writeJsonAtomicSync / writeFileAtomicSync', () => {
    it('AC-H-3: writeJsonAtomicSync produces byte-identical output to writeJsonAtomic', async () => {
      const { writeJsonAtomic, writeJsonAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-'))
      try {
        const asyncPath = join(dir, 'async.json')
        const syncPath = join(dir, 'sync.json')
        const value = { a: 1, nested: { b: [2, 3] } }
        await writeJsonAtomic(asyncPath, value)
        writeJsonAtomicSync(syncPath, value)
        expect(readFileSync(syncPath)).toEqual(readFileSync(asyncPath))
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-3 + AC-H-6: writeFileAtomicSync replaces existing content verbatim', async () => {
      const { writeFileAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-'))
      try {
        const filePath = join(dir, 'target.md')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(filePath, 'OLD', 'utf8')
        writeFileAtomicSync(filePath, 'NEW')
        expect(readFileSync(filePath, 'utf8')).toBe('NEW')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-4 sync: no stray *.tmp.* after writeFileAtomicSync success', async () => {
      const { writeFileAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-'))
      try {
        const filePath = join(dir, 'clean.md')
        writeFileAtomicSync(filePath, 'payload')
        const { readdirSync } = await import('node:fs')
        const files = readdirSync(dir)
        expect(files).toEqual(['clean.md'])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-5 sync: write fails (read-only dir) → target unchanged, no stray tmp, original error rethrown', async () => {
      // ESM module namespace objects are not configurable so vi.spyOn(fs,'writeFileSync')
      // is not available. Use a real read-only directory scenario instead.
      const { writeFileAtomicSync } = await import('../json-io.mjs')
      const { chmodSync, writeFileSync, readdirSync, mkdirSync } = await import('node:fs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-fail-'))
      const subDir = join(dir, 'ro')
      mkdirSync(subDir)
      const filePath = join(subDir, 'target.md')
      writeFileSync(filePath, 'OLD', 'utf8')
      chmodSync(subDir, 0o444)
      try {
        let thrownError = null
        try {
          writeFileAtomicSync(filePath, 'NEW')
        } catch (e) {
          thrownError = e
        }
        expect(thrownError).not.toBeNull()
        expect(thrownError.code).toBe('EACCES')
        chmodSync(subDir, 0o755)
        expect(readFileSync(filePath, 'utf8')).toBe('OLD')
        const leftovers = readdirSync(subDir).filter(p => p.includes('.tmp.'))
        expect(leftovers).toEqual([])
      } finally {
        chmodSync(subDir, 0o755)
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-7 sync: temp file lives in dirname(target) — no stray tmp confirms same-dir rename', async () => {
      // ESM spy on renameSync is not available. Instead: verify via a successful call
      // that the only file present after the call is the target (no cross-dir confusion),
      // and a nested subDir write confirms the temp was created in the same leaf dir.
      const { writeFileAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-'))
      try {
        const subDir = join(dir, 'leaf')
        const { mkdirSync, readdirSync } = await import('node:fs')
        mkdirSync(subDir)
        const filePath = join(subDir, 'doc.md')
        writeFileAtomicSync(filePath, 'payload')
        // Only the target file exists in leaf dir; no .tmp. anywhere
        const leafFiles = readdirSync(subDir)
        expect(leafFiles).toEqual(['doc.md'])
        const rootFiles = readdirSync(dir)
        // parent dir only contains 'leaf' — no stray tmp leaked up
        expect(rootFiles.filter(f => f.includes('.tmp.'))).toEqual([])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})
