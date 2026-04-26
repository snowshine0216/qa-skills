import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  countFindings,
  deltaFindings,
  buildFindingsAnnotation,
} from '../lib/findingsTracker.mjs'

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
