import { describe, expect, it } from 'vitest'
import { buildPhase6Description } from '../../lib/phaseDescriptions/phase6.mjs'

const baseArgs = {
  featureId: 'FEAT1',
  runDir: '/tmp/run',
  paths: {
    inputDraftPath: '/tmp/run/drafts/qa_plan_phase5b_r1.md',
    outputDraftPath: '/tmp/run/drafts/qa_plan_phase6_r1.md',
  },
}

describe('Phase 6 description — verbatim risk transitions', () => {
  it('instructs emitting each claimed risk_vectors[].transitions[] string verbatim as an action step', () => {
    const prompt = buildPhase6Description(baseArgs)
    expect(prompt).toContain(
      'RISK TRANSITIONS (BLOCKING when `coverage_ledger_FEAT1.json` carries `risk_vectors[]`): on the scenario that claims each `risk_<8hex>` via `- Risk refs:`, emit that row’s `transitions[]` text verbatim as an action step. The risk-traceability gate is exact string match; close synonyms fail.',
    )
  })
})
