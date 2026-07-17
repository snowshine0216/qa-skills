// Regression guard for the isolation escape documented in
// test-setup/capability-fetch-isolation.mjs (Task 4,
// docs/2026-07-17-capability-evidence-acquisition/plan.md): the
// capability-fetch lane flipped from opt-in to ON BY DEFAULT, so
// resolveCapabilityFetchExecFile/resolveCapabilityFetchConfluenceConfig now
// spawn a real subprocess / read real ~/.confluence-cli/config.json unless
// FQPO_ENABLE_CAPABILITY_FETCH is explicitly '0' (or 'false'). The setup file
// defaults it to '0' for every suite that inherits process.env — but only if
// the active vitest config actually loads it.
//
// This mirrors parityMapIsolation.test.mjs's own precedent EXACTLY: that guard
// exists because the root config loaded its setup file but the per-skill
// configs didn't, and phase-2.5 subprocess tests silently wrote real shards
// into the committed directory before anyone noticed. The same class of
// drift here means a future config change (a new per-skill vitest.config.js,
// or someone dropping the setup file from the array during an edit) would
// silently turn every `required`-decision subprocess/in-process test back
// into a live network caller / real-credential reader. This asserts the
// INVARIANT (the env var, not the wiring), so it fails under ANY config that
// forgets the setup file.
import { describe, it, expect } from 'vitest'

describe('capability-fetch isolation guard', () => {
  it('defaults FQPO_ENABLE_CAPABILITY_FETCH to "0" for every suite that does not opt in itself', () => {
    expect(process.env.FQPO_ENABLE_CAPABILITY_FETCH).toBe('0')
  })
})
