import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  harvestPlannerShardUsage,
  harvestReviewerUsage,
  harvestStagedUsage,
} from '../../lib/run-reporting/usageHarvest.mjs'

const PLANNER_LABEL = 'test-plan-shard-library-01'
const REVIEW_LABEL = 'test-plan-review-library-01'
const INPUT_TOKENS = 111
const OUTPUT_TOKENS = 222

function unitBlock(id = 'scenario-01--Library-Dashboard--view') {
  return `<!-- unit: ${id} -->
### ${id} — Login flow (Library-Dashboard/view)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** QA-Dash
**Depends on:** (none)

**Setup:**
1. [ ] Open Library.

**Checks:**
- [ ] \`chk-1\` rows = 86
`
}

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-usage-harvest-')) })
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

describe('harvestStagedUsage', () => {
  it('harvests staged planner Usage onto the durable sidecar before strip', async () => {
    const stagedPath = join(runDir, '.staging', 'test_progress', 'library-01.md')
    const canonicalPath = join(runDir, 'test_progress', 'shards', 'library-01.md')
    mkdirSync(dirname(stagedPath), { recursive: true })
    mkdirSync(dirname(canonicalPath), { recursive: true })
    writeFileSync(stagedPath, `${unitBlock()}
## Usage

- input_tokens: ${INPUT_TOKENS}
- output_tokens: ${OUTPUT_TOKENS}
`, 'utf8')
    writeFileSync(canonicalPath, unitBlock(), 'utf8')

    const result = await harvestStagedUsage({
      runDir,
      label: PLANNER_LABEL,
      agentName: 'qa-test-planner',
      stagedPath,
    })

    const sidecarPath = join(runDir, 'test_progress', 'shards', `${PLANNER_LABEL}.usage.json`)
    expect(result.harvested).toBe(true)
    expect(existsSync(sidecarPath)).toBe(true)
    expect(JSON.parse(readFileSync(sidecarPath, 'utf8'))).toMatchObject({
      input_tokens: INPUT_TOKENS,
      output_tokens: OUTPUT_TOKENS,
    })
    expect(readFileSync(canonicalPath, 'utf8')).not.toMatch(/^## Usage\s*$/m)
    expect(readFileSync(stagedPath, 'utf8')).toMatch(/^## Usage\s*$/m)
  })

  it('writes no sidecar and invents no zeros when Usage is missing', async () => {
    const stagedPath = join(runDir, '.staging', 'test_progress', 'library-01.md')
    mkdirSync(dirname(stagedPath), { recursive: true })
    writeFileSync(stagedPath, unitBlock(), 'utf8')

    const result = await harvestStagedUsage({
      runDir,
      label: PLANNER_LABEL,
      agentName: 'qa-test-planner',
      stagedPath,
    })

    const sidecarPath = join(runDir, 'test_progress', 'shards', `${PLANNER_LABEL}.usage.json`)
    expect(result.harvested).toBe(false)
    expect(existsSync(sidecarPath)).toBe(false)
  })

  it('copies a review staging sidecar to the durable reviews path', async () => {
    const stagedPath = join(runDir, '.staging', 'reviews', 'test-plan', 'library-01.json')
    mkdirSync(dirname(stagedPath), { recursive: true })
    writeFileSync(stagedPath, JSON.stringify({ verdict: 'PASS', findings: [] }), 'utf8')
    writeFileSync(join(dirname(stagedPath), `${REVIEW_LABEL}.usage.json`), JSON.stringify({
      input_tokens: INPUT_TOKENS,
      output_tokens: OUTPUT_TOKENS,
      tokens_source: 'agent_reported',
    }), 'utf8')

    const result = await harvestStagedUsage({
      runDir,
      label: REVIEW_LABEL,
      agentName: 'qa-test-reviewer',
      stagedPath,
    })

    const durableSidecar = join(runDir, 'reviews', 'test-plan', `${REVIEW_LABEL}.usage.json`)
    expect(result.harvested).toBe(true)
    expect(existsSync(durableSidecar)).toBe(true)
    expect(JSON.parse(readFileSync(durableSidecar, 'utf8'))).toEqual({
      input_tokens: INPUT_TOKENS,
      output_tokens: OUTPUT_TOKENS,
      tokens_source: 'agent_reported',
    })
  })

  it('does not invent usage from review JSON when no sidecar exists', async () => {
    const stagedPath = join(runDir, '.staging', 'reviews', 'test-plan', 'library-01.json')
    mkdirSync(dirname(stagedPath), { recursive: true })
    writeFileSync(stagedPath, JSON.stringify({
      verdict: 'PASS',
      input_tokens: 9,
      output_tokens: 8,
    }), 'utf8')

    const result = await harvestStagedUsage({
      runDir,
      label: REVIEW_LABEL,
      agentName: 'qa-test-reviewer',
      stagedPath,
    })

    const durableSidecar = join(runDir, 'reviews', 'test-plan', `${REVIEW_LABEL}.usage.json`)
    expect(result.harvested).toBe(false)
    expect(existsSync(durableSidecar)).toBe(false)
  })
})

describe('harvestPlannerShardUsage', () => {
  it('harvests staged planner Usage onto the durable sidecar before strip', async () => {
    const stagedPath = join(runDir, '.staging', 'test_progress', 'library-01.md')
    const canonicalPath = join(runDir, 'test_progress', 'shards', 'library-01.md')
    mkdirSync(dirname(stagedPath), { recursive: true })
    mkdirSync(dirname(canonicalPath), { recursive: true })
    writeFileSync(stagedPath, `${unitBlock()}
## Usage

- input_tokens: ${INPUT_TOKENS}
- output_tokens: ${OUTPUT_TOKENS}
`, 'utf8')
    writeFileSync(canonicalPath, unitBlock(), 'utf8')

    const result = await harvestPlannerShardUsage({ runDir, shardId: 'library-01', stagedPath })

    const sidecarPath = join(runDir, 'test_progress', 'shards', `${PLANNER_LABEL}.usage.json`)
    expect(result.harvested).toBe(true)
    expect(existsSync(sidecarPath)).toBe(true)
    expect(JSON.parse(readFileSync(sidecarPath, 'utf8'))).toMatchObject({
      input_tokens: INPUT_TOKENS,
      output_tokens: OUTPUT_TOKENS,
    })
    expect(readFileSync(canonicalPath, 'utf8')).not.toMatch(/^## Usage\s*$/m)
    expect(readFileSync(stagedPath, 'utf8')).toMatch(/^## Usage\s*$/m)
  })

  it('writes no sidecar and invents no zeros when Usage is missing', async () => {
    const stagedPath = join(runDir, '.staging', 'test_progress', 'library-01.md')
    mkdirSync(dirname(stagedPath), { recursive: true })
    writeFileSync(stagedPath, unitBlock(), 'utf8')

    const result = await harvestPlannerShardUsage({ runDir, shardId: 'library-01', stagedPath })

    expect(result.harvested).toBe(false)
    expect(existsSync(join(runDir, 'test_progress', 'shards', `${PLANNER_LABEL}.usage.json`))).toBe(false)
  })
})

describe('harvestReviewerUsage', () => {
  it('copies a review staging sidecar to the durable reviews path', async () => {
    const stagedPath = join(runDir, '.staging', 'reviews', 'test-plan', 'library-01.json')
    mkdirSync(dirname(stagedPath), { recursive: true })
    writeFileSync(stagedPath, JSON.stringify({ verdict: 'PASS', findings: [] }), 'utf8')
    writeFileSync(join(dirname(stagedPath), `${REVIEW_LABEL}.usage.json`), JSON.stringify({
      input_tokens: INPUT_TOKENS,
      output_tokens: OUTPUT_TOKENS,
      tokens_source: 'agent_reported',
    }), 'utf8')

    const result = await harvestReviewerUsage({ runDir, targetId: 'library-01', stagedPath })

    const durableSidecar = join(runDir, 'reviews', 'test-plan', `${REVIEW_LABEL}.usage.json`)
    expect(result.harvested).toBe(true)
    expect(JSON.parse(readFileSync(durableSidecar, 'utf8'))).toEqual({
      input_tokens: INPUT_TOKENS,
      output_tokens: OUTPUT_TOKENS,
      tokens_source: 'agent_reported',
    })
  })

  it('does not invent usage from review JSON when no sidecar exists', async () => {
    const stagedPath = join(runDir, '.staging', 'reviews', 'test-plan', 'library-01.json')
    mkdirSync(dirname(stagedPath), { recursive: true })
    writeFileSync(stagedPath, JSON.stringify({
      verdict: 'PASS',
      input_tokens: 9,
      output_tokens: 8,
    }), 'utf8')

    const result = await harvestReviewerUsage({ runDir, targetId: 'library-01', stagedPath })

    expect(result.harvested).toBe(false)
    expect(existsSync(join(runDir, 'reviews', 'test-plan', `${REVIEW_LABEL}.usage.json`))).toBe(false)
  })
})
