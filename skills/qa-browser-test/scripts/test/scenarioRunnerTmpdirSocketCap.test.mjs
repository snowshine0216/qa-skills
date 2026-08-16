// BCIN-8194 pilot landmine 1: the dispatched unit env pointed TMPDIR at the per-attempt
// scratch dir. playwright-cli derives its unix socket from $TMPDIR
// (`$TMPDIR/pw-<id>/cli/<16hex>-<session>.sock`) against the platform's 104-byte
// `sun_path` cap, so under a run-scoped scratch path EVERY unit's session open fails —
// no matter how short the session name is. sessionName.mjs's MAX_SESSION_NAME_LENGTH
// budget silently assumes a normal-length TMPDIR; overriding TMPDIR invalidates it.
//
// The fix is to leave TMPDIR alone so the unit inherits the host's real one. Scratch
// isolation is still delivered explicitly by QA_BROWSER_SCRATCH_DIR, which is what the
// prompt briefing actually teaches the executor to read.

import { describe, it, expect } from 'vitest'
import { buildScenarioManifest } from '../lib/scenario-execution/scenarioRunner.mjs'
import { attemptScratchDir } from '../lib/unit-commit/unitContainer.mjs'
import { MAX_SESSION_NAME_LENGTH } from '../lib/browser-session/sessionName.mjs'

// The real macOS/BSD `sun_path` limit playwright-cli's socket must fit inside.
const SUN_PATH_CAP = 104

// The socket path playwright-cli builds under a given TMPDIR, for a session name at the
// documented budget. Mirrors the layout recorded in sessionName.mjs.
function socketPathLength(tmpdir) {
  const name = 'q'.repeat(MAX_SESSION_NAME_LENGTH)
  return `${tmpdir.replace(/\/$/, '')}/pw-12345/cli/0123456789abcdef-${name}.sock`.length
}

// The production run root, at its real depth — the pilot run that exposed this.
const REAL_RUN_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test'
  + '/BCIN-8194/runs/20260728T100433Z-e4466533'

describe('dispatched unit env must not break the playwright-cli socket budget', () => {
  const scenario = { id: 'campaign_4ba7a04b:master', title: 'one', priority: 'P0', steps: [] }

  // Guard the premise: if the scratch dir were short enough to fit, the rest of this
  // file would be vacuous. It is not — it overshoots by ~100 bytes.
  it('the attempt scratch dir is far too deep to host a playwright-cli socket', () => {
    const scratch = attemptScratchDir(REAL_RUN_DIR, 'scenario', scenario.id, 1)
    expect(socketPathLength(scratch)).toBeGreaterThan(SUN_PATH_CAP)
  })

  for (const [label, opts] of [
    ['serial (default generation)', undefined],
    ['serial with an explicit generation', { generation: 4 }],
    ['parallel (lane-pinned)', { laneSession: 'qa-r-w2', generation: 3 }],
  ]) {
    it(`${label}: does not override TMPDIR, so the unit inherits the host's`, () => {
      const m = buildScenarioManifest(REAL_RUN_DIR, scenario, 'prompt text', opts)
      expect(m.requests[0].dispatch.env).not.toHaveProperty('TMPDIR')
    })

    it(`${label}: still pins QA_BROWSER_SCRATCH_DIR to this attempt`, () => {
      const m = buildScenarioManifest(REAL_RUN_DIR, scenario, 'prompt text', opts)
      const expected = attemptScratchDir(REAL_RUN_DIR, 'scenario', scenario.id, opts?.generation ?? 1)
      expect(m.requests[0].dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expected)
    })
  }
})
