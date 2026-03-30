import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { computeAction, readExistingRisk } from '../lib/compute_defect_plan.mjs'

describe('computeAction', () => {
  let repoRoot

  beforeEach(() => {
    repoRoot = mkdtempSync(join(tmpdir(), 'compute-action-'))
  })

  afterEach(() => rmSync(repoRoot, { recursive: true }))

  it('returns "analyze" when no plan file exists', () => {
    expect(computeAction('ABC-123', repoRoot)).toBe('analyze')
  })

  it('returns "rerun" when plan file exists but tester_handoff.json is missing', () => {
    const dir = join(repoRoot, 'output', 'single-defects-analysis', 'ABC-123')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'ABC-123_TESTING_PLAN.md'), '# Plan content')
    expect(computeAction('ABC-123', repoRoot)).toBe('rerun')
  })

  it('returns "rerun" when plan file is empty (0 bytes)', () => {
    const dir = join(repoRoot, 'output', 'single-defects-analysis', 'ABC-123')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'ABC-123_TESTING_PLAN.md'), '')
    writeFileSync(join(dir, 'tester_handoff.json'), '{}')
    expect(computeAction('ABC-123', repoRoot)).toBe('rerun')
  })

  it('returns "use_existing" when plan and handoff both exist and plan is non-empty', () => {
    const dir = join(repoRoot, 'output', 'single-defects-analysis', 'ABC-123')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'ABC-123_TESTING_PLAN.md'), '# Plan content')
    writeFileSync(join(dir, 'tester_handoff.json'), '{"risk_level":"high"}')
    expect(computeAction('ABC-123', repoRoot)).toBe('use_existing')
  })

  it('handles different issue key formats', () => {
    expect(computeAction('PROJ-9999', repoRoot)).toBe('analyze')
    expect(computeAction('XY-1', repoRoot)).toBe('analyze')
  })
})

describe('readExistingRisk', () => {
  let repoRoot

  beforeEach(() => {
    repoRoot = mkdtempSync(join(tmpdir(), 'read-risk-'))
  })

  afterEach(() => rmSync(repoRoot, { recursive: true }))

  it('returns null when handoff file does not exist', () => {
    expect(readExistingRisk('ABC-123', repoRoot)).toBeNull()
  })

  it('returns risk_level from handoff when present', () => {
    const dir = join(repoRoot, 'output', 'single-defects-analysis', 'ABC-123')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'tester_handoff.json'), '{"risk_level":"critical"}')
    expect(readExistingRisk('ABC-123', repoRoot)).toBe('critical')
  })

  it('returns null when risk_level is absent from handoff', () => {
    const dir = join(repoRoot, 'output', 'single-defects-analysis', 'ABC-123')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'tester_handoff.json'), '{"issue_key":"ABC-123"}')
    expect(readExistingRisk('ABC-123', repoRoot)).toBeNull()
  })

  it('returns null when handoff JSON is malformed', () => {
    const dir = join(repoRoot, 'output', 'single-defects-analysis', 'ABC-123')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'tester_handoff.json'), 'not json {{{')
    expect(readExistingRisk('ABC-123', repoRoot)).toBeNull()
  })
})
