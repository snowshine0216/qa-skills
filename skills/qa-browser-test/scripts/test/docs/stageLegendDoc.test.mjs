// The committed doc must actually BE the generator's output.
//
// buildStageLegendRows agreeing with TRACE_PIPELINE is worthless if the published
// reference is a hand-edited copy that drifted — a reader trusts the doc, not the
// module. Same guard qa-plan-orchestrator puts on its workflow card
// (test/docs/phaseLegendDoc.test.mjs), applied to markdown.
//
// It also pins the doc as the drift-guard the dashboard's registry entry needs:
// tools/run-dashboard/skillRegistry.mjs renders these notes on the phase ledger,
// and its own header requires that any notes it shows have a committed doc behind
// them.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TRACE_PIPELINE } from '../../lib/run-context/stagePipeline.mjs'
import { renderStageLegendBlock } from '../../lib/docs/stageLegend.mjs'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const LEGEND_DOC = resolve(skillRoot, 'reference', 'stage-legend.md')
const readLegendDoc = () => readFileSync(LEGEND_DOC, 'utf8')

describe('reference/stage-legend.md', () => {
  it('contains the generator output verbatim, so the doc cannot drift by hand-edit', () => {
    expect(readLegendDoc()).toContain(renderStageLegendBlock())
  })

  it('documents every stage the pipeline runs, in order', () => {
    const documented = readLegendDoc()
      .split('\n')
      .filter((line) => line.startsWith('| `'))
      .map((line) => line.split('|')[1].trim().replaceAll('`', ''))
    expect(documented).toEqual(TRACE_PIPELINE.map((entry) => entry.stage))
  })

  it('describes contract-specific modes without promising universal subagents', () => {
    const documented = readLegendDoc()
    expect(documented).toContain('v1/v2 agent dispatch')
    expect(documented).toContain('v3 deterministic projection')
    expect(documented).toContain('v3 deterministic integrity review')
    expect(documented).toContain('0 LLM calls expected')
    expect(documented).not.toContain('spawns qa-test-planner to')
    expect(documented).not.toContain('spawns qa-test-reviewer over')
  })
})
