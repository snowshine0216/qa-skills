// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase6.mjs
// (batch-8, Finding 2 fix). postValidatePhase6 wires validateFinalLayering
// into runValidations as the "phase6 final layering" check — a non-canonical
// top-layer label with no `top_layer_exception` comment must halt the
// phase. Neutralizing this check's `result` to `{ ok: true, failures: [] }`
// must turn this test red.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase6 } from '../../lib/postValidate/postValidatePhase6.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

// "Sorting" is deliberately NOT one of CANONICAL_TOP_LAYERS
// (layeringContracts/canonicalLayeringConstants.mjs) and carries no
// `top_layer_exception` comment — validateFinalLayering must reject it.
// Identical before/after content keeps every OTHER phase6 check (coverage
// preservation, journey synthesis, etc.) trivially satisfied so this test
// isolates the final-layering check specifically.
const DRAFT_WITH_NONCANONICAL_TOP_LAYER = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '',
].join('\n')

const QUALITY_DELTA = '## Verdict\n- return phase6\n'

async function buildFixture(featureId) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase6-layering-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), DRAFT_WITH_NONCANONICAL_TOP_LAYER)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), DRAFT_WITH_NONCANONICAL_TOP_LAYER)
  writeFileSync(join(runDir, 'context', `quality_delta_${featureId}.md`), QUALITY_DELTA)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  return runDir
}

describe('postValidatePhase6 — final layering is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when the final draft uses a non-canonical top-layer label with no exception comment', async () => {
    const featureId = 'TEST-6-LAYERING-NONCANONICAL'
    runDir = await buildFixture(featureId)
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase6(runDir, state)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase6 must reject a non-canonical top-layer label').not.toBeNull()
    expect(caught.message).toContain('phase6 final layering')
    expect(caught.message).toContain('Final draft uses non-canonical top-layer label without exception comment: Sorting')
  })
})
