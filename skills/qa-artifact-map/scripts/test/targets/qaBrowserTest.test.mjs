// skills/qa-artifact-map/scripts/test/targets/qaBrowserTest.test.mjs
//
// Drift guard: re-parses the REAL skills/qa-browser-test/SKILL.md '## Pipeline'
// table on disk (not a fixture copy) and asserts targets/qa-browser-test.mjs's
// `stages` has not drifted from it. Also asserts classifyAll produces zero
// 'unclassified' rows against the three real on-disk run shapes (v1 monolith,
// v2 canonical sharded, Iterates/unit-journal), captured as trimmed fixture
// file lists.
import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import target from '../../../targets/qa-browser-test.mjs'
import { classifyAll } from '../../lib/classify.mjs'
import { deriveStatus, parseRound } from '../../lib/status.mjs'

const SKILL_MD_PATH = fileURLToPath(new URL('../../../../qa-browser-test/SKILL.md', import.meta.url))
const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url))

const FIXTURES = {
  v1Monolith: fileURLToPath(new URL('../fixtures/qbt-bcin8324-filelist.json', import.meta.url)),
  v2CanonicalSharded: fileURLToPath(new URL('../fixtures/qbt-bcin8194-preregen-filelist.json', import.meta.url)),
  iteratesUnitJournal: fileURLToPath(new URL('../fixtures/qbt-bcin8194-iterates-filelist.json', import.meta.url)),
}

// Turns the table's "Stage" column value into this target's stageId scheme
// (independently of targets/qa-browser-test.mjs).
function toStageId(stageColumnValue) {
  return `stage${stageColumnValue.replace(/\./g, '_')}`
}

async function readRealPipelineTableRows() {
  const content = await readFile(SKILL_MD_PATH, 'utf8')
  const lines = content.split('\n')
  const headerIndex = lines.findIndex((line) => /^\|\s*Stage\s*\|\s*Name\s*\|\s*Description\s*\|\s*Output\s*\|/.test(line))
  if (headerIndex === -1) throw new Error('Could not find the "| Stage | Name | Description | Output |" table in SKILL.md')
  const rows = []
  for (let i = headerIndex + 2; i < lines.length; i += 1) {
    const line = lines[i]
    if (!line.startsWith('|')) break
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
    if (cells.length < 4) break
    const [stage, name, description] = cells
    rows.push({ stage, name, description })
  }
  return rows
}

describe('qa-browser-test target: drift guard against the real SKILL.md Pipeline table', () => {
  it('stages[] has the same stage ids, in the same order, as SKILL.md (including 8.6 before 8.5)', async () => {
    const realRows = await readRealPipelineTableRows()
    expect(realRows.length).toBeGreaterThan(0)
    const expectedIds = realRows.map((row) => toStageId(row.stage))
    expect(target.stages.map((stage) => stage.stageId)).toEqual(expectedIds)
  })

  it('stages[] has the same names, in the same order, as SKILL.md', async () => {
    const realRows = await readRealPipelineTableRows()
    expect(target.stages.map((stage) => stage.name)).toEqual(realRows.map((row) => row.name))
  })

  it('stages[] descriptions are copied verbatim from SKILL.md (not invented)', async () => {
    const realRows = await readRealPipelineTableRows()
    expect(target.stages.map((stage) => stage.description)).toEqual(realRows.map((row) => row.description))
  })

  it('has exactly 13 stages', () => {
    expect(target.stages).toHaveLength(13)
  })

  it('every stage has a non-empty agents field extracted from its own Description text (never blank)', () => {
    for (const stage of target.stages) {
      expect(typeof stage.agents).toBe('string')
      expect(stage.agents.length).toBeGreaterThan(0)
    }
  })
})

describe('qa-browser-test target: docsRef pinning (regression guard)', () => {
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

describe.each(Object.entries(FIXTURES))('qa-browser-test target: classification coverage (%s)', (label, fixturePath) => {
  it(`classifies every file in the real (trimmed) ${label} file list with zero unclassified rows`, async () => {
    const fixture = JSON.parse(await readFile(fixturePath, 'utf8'))
    expect(fixture.length).toBeGreaterThan(0)
    const rows = fixture.map((relPath) => ({ relPath }))
    const classified = classifyAll(rows, target, new Map())
    const unclassified = classified.filter((row) => row.stageId === 'unclassified')
    expect(unclassified.map((row) => row.relPath)).toEqual([])
  })
})

describe('qa-browser-test target: legacy attempt status coverage', () => {
  it('extracts all attempt numbers and supersedes every non-highest attempt in the BCIN-8324 fixture', async () => {
    const relPaths = JSON.parse(await readFile(FIXTURES.v1Monolith, 'utf8'))
    const attempts = relPaths.filter((relPath) => /\/attempts\/\d+\/result\.json$/.test(relPath))
    expect(attempts.length).toBeGreaterThan(50)
    expect(attempts.every((relPath) => parseRound(relPath)?.round > 0)).toBe(true)

    const scenarioSix = attempts.filter((relPath) => relPath.includes('/scenario-06/'))
    expect(scenarioSix.map((relPath) => deriveStatus(relPath, relPaths)))
      .toEqual(['superseded', 'final'])
  })
})

describe('qa-browser-test target: promptRef many-to-one / derived-1:1 nuance', () => {
  it('points every object row at the single shared spawn_manifest_objects.json (many-to-one)', () => {
    const rows = [
      { relPath: 'objects/RPT_A/result.json' },
      { relPath: 'objects/RPT_B/result.json' },
    ]
    const classified = classifyAll(rows, target, new Map())
    expect(classified[0].promptRef).toBe('spawn_manifest_objects.json')
    expect(classified[1].promptRef).toBe('spawn_manifest_objects.json')
  })

  it('derives a v3 campaign scenario’s promptRef from the shared campaign token (real on-disk 1:1, not fabricated)', () => {
    const rows = [{ relPath: 'scenarios/campaign_303cec68:master/result.json' }]
    const classified = classifyAll(rows, target, new Map())
    expect(classified[0].promptRef).toBe('spawn_manifest_exec_campaign_303cec68:master.json')
  })

  it('points a legacy (non-campaign) scenario row at the shared spawn_manifest_exec_batch.json', () => {
    const rows = [{ relPath: 'scenarios/scenario-01/result.json' }]
    const classified = classifyAll(rows, target, new Map())
    expect(classified[0].promptRef).toBe('spawn_manifest_exec_batch.json')
  })
})
