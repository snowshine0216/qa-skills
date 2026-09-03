// skills/qa-artifact-map/scripts/test/targets/qaPlanOrchestrator.test.mjs
//
// Drift guard: re-parses the REAL skills/qa-plan-orchestrator/SKILL.md phase
// table on disk (not a fixture copy) and asserts targets/qa-plan-orchestrator.mjs's
// `stages` has not drifted from it. Also asserts classifyAll produces zero
// 'unclassified' rows against the real BCIN-8194 run's (trimmed, fixture-captured)
// file list, plus the four MISMATCH-CORRECTED phase overrides.
import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import target from '../../../targets/qa-plan-orchestrator.mjs'
import { classifyAll } from '../../lib/classify.mjs'

const SKILL_MD_PATH = fileURLToPath(new URL('../../../../qa-plan-orchestrator/SKILL.md', import.meta.url))
const FIXTURE_PATH = fileURLToPath(new URL('../fixtures/qpo-bcin8194-filelist.json', import.meta.url))
const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url))

// Turns the table's "Phase" column value into this target's stageId scheme
// (independently of targets/qa-plan-orchestrator.mjs — a real drift guard must
// not reuse the module under test's own convention helper, if it had one).
function toStageId(phaseColumnValue) {
  return `phase${phaseColumnValue.replace(/\./g, '_')}`
}

async function readRealPhaseTableRows() {
  const content = await readFile(SKILL_MD_PATH, 'utf8')
  const lines = content.split('\n')
  const headerIndex = lines.findIndex((line) => /^\|\s*Phase\s*\|\s*Name\s*\|\s*Description\s*\|/.test(line))
  if (headerIndex === -1) throw new Error('Could not find the "| Phase | Name | Description |" table in SKILL.md')
  const rows = []
  for (let i = headerIndex + 2; i < lines.length; i += 1) {
    const line = lines[i]
    if (!line.startsWith('|')) break
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
    if (cells.length < 3) break
    const [phase, name, description] = cells
    rows.push({ phase, name, description })
  }
  return rows
}

describe('qa-plan-orchestrator target: drift guard against the real SKILL.md phase table', () => {
  it('stages[] has the same stage ids, in the same order, as SKILL.md', async () => {
    const realRows = await readRealPhaseTableRows()
    expect(realRows.length).toBeGreaterThan(0)
    const expectedIds = realRows.map((row) => toStageId(row.phase))
    expect(target.stages.map((stage) => stage.stageId)).toEqual(expectedIds)
  })

  it('stages[] has the same names, in the same order, as SKILL.md', async () => {
    const realRows = await readRealPhaseTableRows()
    expect(target.stages.map((stage) => stage.name)).toEqual(realRows.map((row) => row.name))
  })

  it('stages[] descriptions are copied verbatim from SKILL.md (not invented)', async () => {
    const realRows = await readRealPhaseTableRows()
    expect(target.stages.map((stage) => stage.description)).toEqual(realRows.map((row) => row.description))
  })

  it('has exactly 15 stages (0, 0.5, 1, 2, 2.5, clarification, 3, 4a, 4c, 4b, 4.5, 5a, 5b, 6, 7)', () => {
    expect(target.stages).toHaveLength(15)
    expect(target.stages.map((stage) => stage.stageId)).toContain('phaseclarification')
  })

  it('every stage has a non-empty agents field sourced from the workflow doc / analysis script (never blank)', () => {
    for (const stage of target.stages) {
      expect(typeof stage.agents).toBe('string')
      expect(stage.agents.length).toBeGreaterThan(0)
    }
  })
})

describe('qa-plan-orchestrator target: docsRef pinning (regression guard)', () => {
  it('docsRef.path points at a real file that actually exists in this repo', () => {
    expect(existsSync(join(REPO_ROOT, target.docsRef.path))).toBe(true)
  })

  it('docsRef.asOf is a YYYY-MM-DD date', () => {
    expect(target.docsRef.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('docsRef.asOf is actually grounded in that file’s own content (not an unrelated date)', async () => {
    const content = await readFile(join(REPO_ROOT, target.docsRef.path), 'utf8')
    expect(content).toContain(target.docsRef.asOf)
  })
})

describe('qa-plan-orchestrator target: classification coverage against the real BCIN-8194 run', () => {
  it('classifies every file in the real (trimmed) BCIN-8194 file list with zero unclassified rows', async () => {
    const fixture = JSON.parse(await readFile(FIXTURE_PATH, 'utf8'))
    expect(fixture.length).toBeGreaterThan(0)
    const rows = fixture.map((relPath) => ({ relPath }))
    const classified = classifyAll(rows, target, new Map())
    const unclassified = classified.filter((row) => row.stageId === 'unclassified')
    expect(unclassified.map((row) => row.relPath)).toEqual([])
  })

  it('corrects the three known artifact_lookup self-report mismatches (documented in targets/qa-plan-orchestrator.mjs)', () => {
    const rows = [
      { relPath: 'context/phase5a_round_feedback.md' },
      { relPath: 'context/validator_feedback_phase5a_BCIN-8194.md' },
      { relPath: 'context/duplicate_candidates_BCIN-8194_r1.md' },
      { relPath: 'context/duplicate_candidates_BCIN-8194_r2.md' },
      { relPath: 'context/duplicate_candidates_BCIN-8194_r3.md' },
      { relPath: 'context/wiki_knowledge_BCIN-8194.md' },
    ]
    const classified = classifyAll(rows, target, new Map())
    const byPath = Object.fromEntries(classified.map((row) => [row.relPath, row.stageId]))
    expect(byPath['context/phase5a_round_feedback.md']).toBe('phase5a')
    expect(byPath['context/validator_feedback_phase5a_BCIN-8194.md']).toBe('phase5a')
    expect(byPath['context/duplicate_candidates_BCIN-8194_r1.md']).toBe('phase5a')
    expect(byPath['context/duplicate_candidates_BCIN-8194_r2.md']).toBe('phase5a')
    expect(byPath['context/duplicate_candidates_BCIN-8194_r3.md']).toBe('phase5a')
    expect(byPath['context/wiki_knowledge_BCIN-8194.md']).toBe('phase0')
  })

  it('resolves the .prompt.txt sibling convention for a round-numbered phase output', () => {
    const rows = [{ relPath: 'phase4a_output_r1.md' }]
    const classified = classifyAll(rows, target, new Map())
    expect(classified[0].promptRef).toBe('phase4a_output_r1.md.prompt.txt')
  })

  it('never throws on the real file list, even without a groundTruthMap', async () => {
    const fixture = JSON.parse(await readFile(FIXTURE_PATH, 'utf8'))
    const rows = fixture.map((relPath) => ({ relPath }))
    expect(() => classifyAll(rows, target, undefined)).not.toThrow()
  })
})
