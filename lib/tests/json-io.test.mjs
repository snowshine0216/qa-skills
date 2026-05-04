import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readJson, writeJson, fileExists, nowIso } from '../json-io.mjs'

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
})
