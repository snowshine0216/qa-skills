// Merged and moved out of refine.mjs (batch-7, step 5: spine refresh) —
// physical home is now lib/refine/buildRefineSpineStaleMessage.mjs. Combines
// ../refine.spineStaleMessage.test.mjs (Fix round 1, Finding 2: bootstrap vs
// degraded wording) and the message-only half of
// ../refine.spineMalformed.test.mjs (P1: the malformed-spine-specific
// message). The subprocess-level "malformed coverage_spine.json" smoke test
// from refine.spineMalformed.test.mjs moves to
// ./resolveRefineSpine.test.mjs instead — it exercises resolveRefineSpine's
// full degrade path, not just this pure formatter.
import { describe, it, expect } from 'vitest'
import { buildRefineSpineStaleMessage } from '../../lib/refine/buildRefineSpineStaleMessage.mjs'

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

describe('buildRefineSpineStaleMessage — malformed spine (P1)', () => {
  it('emits a distinct REFINE_SPINE_MALFORMED message naming the path and parse error, never the bootstrap or generic-stale wording', () => {
    const msg = buildRefineSpineStaleMessage('stale', { path: '/run/coverage_spine.json', error: 'Unexpected token N in JSON at position 22' })
    expect(msg).toBe(
      'REFINE_SPINE_MALFORMED: /run/coverage_spine.json — Unexpected token N in JSON at position 22; fix or delete the file, then re-run --refine',
    )
    expect(msg).not.toMatch(/no coverage_spine\.json exists for this run/)
    expect(msg).not.toMatch(/spine not re-resolved against new evidence this round/)
  })

  it('with no malformed diagnosis, status "stale" still falls back to the original generic degraded wording (unchanged)', () => {
    const msg = buildRefineSpineStaleMessage('stale')
    expect(msg).toBe(
      'REFINE_SPINE_STALE: spine not re-resolved against new evidence this round — dimensions may lag; check coverage_spine.json / refine_spine_resolution.json and re-run --refine',
    )
  })

  it('status "absent" is unaffected by the malformed param (bootstrap wording always wins)', () => {
    const msg = buildRefineSpineStaleMessage('absent', { path: '/run/coverage_spine.json', error: 'irrelevant' })
    expect(msg).toBe(
      'REFINE_SPINE_STALE: no coverage_spine.json exists for this run — refine proceeds without spine dimensions; to add them, run the phase pipeline (phase 2.5) for this feature first',
    )
  })
})
