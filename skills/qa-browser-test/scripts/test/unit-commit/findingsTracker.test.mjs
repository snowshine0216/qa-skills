import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  countFindings,
  deltaFindings,
  buildFindingsAnnotation,
  writeFindingsBeforeCache, readFindingsBeforeCache,
  readSharedFindingsForUnit,
  formatFindingsSection,
} from '../../lib/unit-commit/findingsTracker.mjs'

describe('countFindings', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ft-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('returns 0 when findings.jsonl is absent', async () => {
    expect(await countFindings(runDir)).toBe(0)
  })

  it('returns 0 for an empty file', async () => {
    writeFileSync(join(runDir, 'findings.jsonl'), '')
    expect(await countFindings(runDir)).toBe(0)
  })

  it('returns the number of non-empty newline-terminated lines', async () => {
    writeFileSync(join(runDir, 'findings.jsonl'),
      '{"a":1}\n{"b":2}\n{"c":3}\n')
    expect(await countFindings(runDir)).toBe(3)
  })

  it('skips blank lines (defensive — counts only non-empty)', async () => {
    writeFileSync(join(runDir, 'findings.jsonl'),
      '{"a":1}\n\n{"b":2}\n')
    expect(await countFindings(runDir)).toBe(2)
  })
})

describe('deltaFindings', () => {
  it('subtracts before from after', () => {
    expect(deltaFindings(2, 5)).toBe(3)
  })

  it('clamps negative results to 0 (file shouldn\'t shrink, but defensive)', () => {
    expect(deltaFindings(5, 2)).toBe(0)
  })

  it('handles zero before/after', () => {
    expect(deltaFindings(0, 0)).toBe(0)
  })
})

describe('buildFindingsAnnotation', () => {
  it('returns the four canonical fields', () => {
    const annotation = buildFindingsAnnotation({
      before: 2, after: 5, label: 'scenario-01',
    })
    expect(annotation).toEqual({
      findings_before: 2,
      findings_after: 5,
      findings_captured: 3,
      label: 'scenario-01',
    })
  })

  it('reports findings_captured: 0 when no delta', () => {
    const annotation = buildFindingsAnnotation({
      before: 7, after: 7, label: 'object-foo',
    })
    expect(annotation.findings_captured).toBe(0)
  })
})

describe('findings_before cache (per-unit rework)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ft-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writeFindingsBeforeCache stores integer at <unitDir>/.findings_before', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeFindingsBeforeCache(join(runDir, 'objects/A'), 7)
    expect(existsSync(join(runDir, 'objects/A/.findings_before'))).toBe(true)
  })

  it('readFindingsBeforeCache returns the stored integer', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeFindingsBeforeCache(join(runDir, 'objects/A'), 7)
    expect(await readFindingsBeforeCache(join(runDir, 'objects/A'))).toBe(7)
  })

  it('readFindingsBeforeCache returns 0 when the file is missing', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    expect(await readFindingsBeforeCache(join(runDir, 'objects/A'))).toBe(0)
  })

  it('readFindingsBeforeCache returns 0 when the file content is malformed', async () => {
    const { writeFile } = await import('node:fs/promises')
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeFile(join(runDir, 'objects/A/.findings_before'), 'not-a-number', 'utf8')
    expect(await readFindingsBeforeCache(join(runDir, 'objects/A'))).toBe(0)
  })
})

describe('readSharedFindingsForUnit (#7 race-safe attribution)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ft-shared-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  const shared = () => join(dir, 'findings.jsonl')

  it('returns only the records tagged with the given unit_id', async () => {
    writeFileSync(shared(),
      JSON.stringify({ unit_id: 'scenario-01', finding: 'a' }) + '\n' +
      JSON.stringify({ unit_id: 'scenario-02', finding: 'b' }) + '\n' +
      JSON.stringify({ unit_id: 'scenario-01', finding: 'c' }) + '\n')
    const owned = await readSharedFindingsForUnit(shared(), 'scenario-01')
    expect(owned.map(r => r.finding)).toEqual(['a', 'c'])
  })

  it('returns [] when the shared file is absent (ENOENT)', async () => {
    expect(await readSharedFindingsForUnit(shared(), 'scenario-01')).toEqual([])
  })

  it('ignores untagged records and skips malformed lines', async () => {
    writeFileSync(shared(),
      JSON.stringify({ finding: 'untagged' }) + '\n' +
      '{not json}\n' +
      JSON.stringify({ unit_id: 'scenario-01', finding: 'ok' }) + '\n')
    const owned = await readSharedFindingsForUnit(shared(), 'scenario-01')
    expect(owned.map(r => r.finding)).toEqual(['ok'])
  })
})

describe('formatFindingsSection (#8 consolidated headline + reconciliation)', () => {
  const rows = [
    { item: 'scenario-01', type: 'scenario', count: 2 },
    { item: 'scenario-02', type: 'scenario', count: 1 },
  ]

  it('makes a clean run explicit instead of returning an ambiguous blank', () => {
    expect(formatFindingsSection({ rows: [], consolidatedCount: 0 })).toContain('0 findings captured')
  })

  it('leads with the consolidated total and renders the per-unit table', () => {
    const out = formatFindingsSection({ rows, consolidatedCount: 3 })
    expect(out).toContain('Total findings captured (consolidated): 3')
    expect(out).toContain('| scenario-01 | scenario | 2 |')
    expect(out).toContain('| scenario-02 | scenario | 1 |')
  })

  it('does NOT flag a delta when per-unit attribution sums to the consolidated count', () => {
    const out = formatFindingsSection({ rows, consolidatedCount: 3 })
    expect(out).not.toMatch(/untagged|delta|does not match/i)
  })

  it('flags the delta when consolidated exceeds per-unit attribution (untagged findings)', () => {
    const out = formatFindingsSection({ rows, consolidatedCount: 5 })
    // consolidated 5, attributed 3 -> 2 untagged
    expect(out).toMatch(/2 finding\(s\) .*without a resolvable unit_id/i)
  })

  it('still emits the headline when consolidated > 0 but no unit attributed (all untagged)', () => {
    const out = formatFindingsSection({ rows: [], consolidatedCount: 4 })
    expect(out).toContain('Total findings captured (consolidated): 4')
    expect(out).toMatch(/4 finding\(s\) .*without a resolvable unit_id/i)
  })
})
