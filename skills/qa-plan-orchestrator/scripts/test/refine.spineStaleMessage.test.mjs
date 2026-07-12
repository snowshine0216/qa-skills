// Fix round 1, Finding 2: REFINE_SPINE_STALE used one message for two different
// conditions. For "no coverage_spine.json ever existed" (phase 2.5 never ran for this
// run dir) the printed remediation told the operator to "check coverage_spine.json /
// refine_spine_resolution.json and re-run --refine" — but --refine never bootstraps a
// spine, so that loop never terminates. Split the message by the real
// resolveRefineSpine outcome ('absent' vs everything else, i.e. 'stale'/degraded).
import { describe, it, expect } from 'vitest'
import { buildRefineSpineStaleMessage } from '../lib/refine.mjs'

describe('buildRefineSpineStaleMessage — bootstrap vs degraded wording (Finding 2)', () => {
  it('absent (no coverage_spine.json ever existed): points at the phase pipeline, never at --refine', () => {
    const msg = buildRefineSpineStaleMessage('absent')
    expect(msg).toBe(
      'REFINE_SPINE_STALE: no coverage_spine.json exists for this run — refine proceeds without spine dimensions; to add them, run the phase pipeline (phase 2.5) for this feature first',
    )
    expect(msg).not.toMatch(/re-run --refine/)
  })

  it('stale (a prior spine exists but was not refreshed this round — degraded resolver output): keeps the check/re-run wording', () => {
    const msg = buildRefineSpineStaleMessage('stale')
    expect(msg).toBe(
      'REFINE_SPINE_STALE: spine not re-resolved against new evidence this round — dimensions may lag; check coverage_spine.json / refine_spine_resolution.json and re-run --refine',
    )
  })
})
