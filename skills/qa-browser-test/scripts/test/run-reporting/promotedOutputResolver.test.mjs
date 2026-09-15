import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, unlinkSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { resolvePromotedOutput } from '../../lib/run-reporting/promotedOutputResolver.mjs'
import { harvestStagedUsage } from '../../lib/run-reporting/usageHarvest.mjs'
import { captureOrchestratorUsage } from '../../lib/run-reporting/orchestratorUsage.mjs'

const LABEL = 'test-plan-shard-library-01'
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

function plannerMarkdownWithUsage() {
  return `${unitBlock()}
## Usage

- input_tokens: ${INPUT_TOKENS}
- output_tokens: ${OUTPUT_TOKENS}
`
}

function writePlannerFixture(runDir, { withUsage }) {
  const stagingPath = join(runDir, '.staging', 'test_progress', 'library-01.md')
  const canonicalPath = join(runDir, 'test_progress', 'shards', 'library-01.md')
  mkdirSync(dirname(stagingPath), { recursive: true })
  mkdirSync(dirname(canonicalPath), { recursive: true })
  writeFileSync(stagingPath, withUsage ? plannerMarkdownWithUsage() : unitBlock(), 'utf8')
  writeFileSync(canonicalPath, unitBlock(), 'utf8')
  writeFileSync(join(runDir, 'spawn_manifest_test_plan.json'), JSON.stringify({
    requests: [{
      openclaw: {
        agentName: 'qa-test-planner',
        args: { label: LABEL, output_file: stagingPath },
      },
    }],
  }), 'utf8')
  return { stagingPath, canonicalPath }
}

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-promoted-out-')) })
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

describe('resolvePromotedOutput + harvestStagedUsage', () => {
  it('resolves staged planner output to promoted shard and harvests Usage before strip', async () => {
    const { stagingPath, canonicalPath } = writePlannerFixture(runDir, { withUsage: true })

    await harvestStagedUsage({
      runDir,
      label: LABEL,
      agentName: 'qa-test-planner',
      stagedPath: stagingPath,
    })

    const sidecarPath = join(runDir, 'test_progress', 'shards', `${LABEL}.usage.json`)
    expect(existsSync(sidecarPath)).toBe(true)
    const sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8'))
    expect(sidecar.input_tokens).toBe(INPUT_TOKENS)
    expect(sidecar.output_tokens).toBe(OUTPUT_TOKENS)

    unlinkSync(stagingPath)

    const resolved = resolvePromotedOutput({
      runDir,
      request: {
        label: LABEL,
        agentName: 'qa-test-planner',
        outputFile: stagingPath,
      },
    })
    expect(resolved.outputFile).toBe(canonicalPath)
    expect(resolved.state).toBe('promoted')
    expect(existsSync(canonicalPath)).toBe(true)
    expect(readFileSync(canonicalPath, 'utf8')).not.toMatch(/^## Usage\s*$/m)

    const capture = await captureOrchestratorUsage(runDir)
    expect(capture.capturedKeys).toContain(LABEL)
    expect(capture.missingKeys).not.toContain(LABEL)
    expect(capture.input_tokens).toBe(INPUT_TOKENS)
    expect(capture.output_tokens).toBe(OUTPUT_TOKENS)
  })

  it('does not invent zeros when staged planner markdown has no Usage', async () => {
    const { stagingPath } = writePlannerFixture(runDir, { withUsage: false })

    await harvestStagedUsage({
      runDir,
      label: LABEL,
      agentName: 'qa-test-planner',
      stagedPath: stagingPath,
    })

    const sidecarPath = join(runDir, 'test_progress', 'shards', `${LABEL}.usage.json`)
    expect(existsSync(sidecarPath)).toBe(false)

    unlinkSync(stagingPath)

    const capture = await captureOrchestratorUsage(runDir)
    expect(capture.missingKeys).toContain(LABEL)
    expect(capture.capturedKeys).not.toContain(LABEL)
    expect(capture.input_tokens).toBe(0)
    expect(capture.output_tokens).toBe(0)
  })
})
