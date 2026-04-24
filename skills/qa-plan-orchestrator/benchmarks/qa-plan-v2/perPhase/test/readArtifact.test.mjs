import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readGoldenPlan, readLabelMap, relativeTo } from '../shared/readArtifact.mjs'

describe('shared/readArtifact.relativeTo', () => {
  it('strips runDir prefix from paths inside runDir', () => {
    expect(relativeTo('/tmp/run', '/tmp/run/context/foo.md')).toBe('context/foo.md')
  })

  it('returns the original path for paths NOT inside runDir (prefix-match guard)', () => {
    // /tmp/run is a prefix of /tmp/run-2 — old startsWith check would misclassify this
    expect(relativeTo('/tmp/run', '/tmp/run-2/foo.md')).toBe('/tmp/run-2/foo.md')
  })

  it('returns the original path when absolutePath is outside runDir', () => {
    expect(relativeTo('/tmp/run', '/other/path/file.md')).toBe('/other/path/file.md')
  })

  it('handles runDir itself (zero-length relative path)', () => {
    expect(relativeTo('/tmp/run', '/tmp/run')).toBe('')
  })

  it('returns non-string input unchanged', () => {
    expect(relativeTo('/tmp/run', null)).toBe(null)
    expect(relativeTo('/tmp/run', undefined)).toBe(undefined)
    expect(relativeTo('/tmp/run', 42)).toBe(42)
  })
})

describe('shared/readArtifact.readGoldenPlan', () => {
  it('returns content of golden_qa_plan.md when present', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rgp-'))
    try {
      writeFileSync(join(dir, 'golden_qa_plan.md'), '## Golden', 'utf8')
      expect(await readGoldenPlan(dir)).toBe('## Golden')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('falls back to qa_plan_final.md when golden_qa_plan.md is absent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rgp-'))
    try {
      writeFileSync(join(dir, 'qa_plan_final.md'), '## Final', 'utf8')
      expect(await readGoldenPlan(dir)).toBe('## Final')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('prefers golden_qa_plan.md over qa_plan_final.md when both exist', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rgp-'))
    try {
      writeFileSync(join(dir, 'golden_qa_plan.md'), '## Golden', 'utf8')
      writeFileSync(join(dir, 'qa_plan_final.md'), '## Final', 'utf8')
      expect(await readGoldenPlan(dir)).toBe('## Golden')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('returns null when neither candidate exists', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rgp-'))
    try {
      expect(await readGoldenPlan(dir)).toBeNull()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('returns null when expectedDir is falsy', async () => {
    expect(await readGoldenPlan(null)).toBeNull()
    expect(await readGoldenPlan(undefined)).toBeNull()
    expect(await readGoldenPlan('')).toBeNull()
  })
})

describe('shared/readArtifact.readLabelMap', () => {
  it('parses and returns a valid label_map.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rlm-'))
    try {
      writeFileSync(join(dir, 'label_map.json'), '{"smoke":"e2e"}', 'utf8')
      expect(await readLabelMap(dir)).toEqual({ smoke: 'e2e' })
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('returns {} when label_map.json is absent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rlm-'))
    try {
      expect(await readLabelMap(dir)).toEqual({})
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('returns {} when label_map.json contains an array', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rlm-'))
    try {
      writeFileSync(join(dir, 'label_map.json'), '["a","b"]', 'utf8')
      expect(await readLabelMap(dir)).toEqual({})
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('returns {} when expectedDir is falsy', async () => {
    expect(await readLabelMap(null)).toEqual({})
    expect(await readLabelMap(undefined)).toEqual({})
  })
})
