// Production-source contract (drift-remediation plan §4.5).
//
// Runtime comments and operator-facing remediation text describe the SAME
// architecture the ADRs describe. Two specific regressions are pinned:
//
//   1. Policy comments at the capability-fetch decision sites still called the
//      lane an "explicit opt-in" and described a failure as "inert by default",
//      terminology ADR 0025 retired when the lane became default-on. A comment
//      that misstates a default is worse than no comment: it is the thing the
//      next reader trusts before reading the predicate.
//
//   2. describeCapabilityFetchFailure told an operator facing an ambiguous
//      Confluence multi-hit to "wire the summarizer" — an action that cannot be
//      taken, because the summarizer is already wired on both production legs.
//      A NEXT_ACTION naming an unreachable action is the same defect class as a
//      halt whose remediation cannot be followed, which this ADR lane has hit
//      repeatedly.
//
// SCOPE: assertions are limited to the named production sites. Historical test
// descriptions and ADR quotations legitimately contain the retired terms, so a
// repository-wide word ban would be both wrong and unmaintainable.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'
import { describeCapabilityFetchFailure } from '../../lib/capability/ensureCapabilityEvidence.mjs'

const LIB = join(repoRoot(), 'skills', 'qa-plan-orchestrator', 'scripts', 'lib')

const SOURCES = {
  'ensureCapabilityEvidence.mjs': readFileSync(join(LIB, 'capability', 'ensureCapabilityEvidence.mjs'), 'utf8'),
  'runPhase2_5.mjs': readFileSync(join(LIB, 'runPhase2_5.mjs'), 'utf8'),
  // batch-6 moved the capability-fetch default-on policy comment out of
  // runPhase2_5.mjs and into this leaf (prepareCapabilityEvidence.mjs:78-83) —
  // it must stay named here or this guard stops watching the site it exists
  // to police (mutation-proved: see fragile-guards.md).
  'prepareCapabilityEvidence.mjs': readFileSync(join(LIB, 'capability', 'prepareCapabilityEvidence.mjs'), 'utf8'),
  // batch-7 step 4 moved the SAME class of comment out of refine.mjs's
  // prepareRefineCapabilityEvidence and into this leaf (the refine-leg twin
  // of prepareCapabilityEvidence.mjs above). batch-7 step 8 then moved the
  // CALL SITE itself one level deeper, out of refine.mjs entirely and into
  // resolveRefineRoundDecision.mjs (below) — refine.mjs no longer names or
  // calls anything capability-fetch-related at all, so it is intentionally
  // NOT in this map any more (a decoy entry with no real site behind it would
  // be exactly the vacuous-guard failure mode this file exists to prevent).
  // Mutation-proved: see fragile-guards.md.
  'refine/prepareRefineCapabilityEvidence.mjs': readFileSync(join(LIB, 'refine', 'prepareRefineCapabilityEvidence.mjs'), 'utf8'),
  // batch-7 step 8: the runRefine call site that used to live directly in
  // refine.mjs now lives here, one level of delegation deeper
  // (runRefine -> resolveRefineRoundDecision -> prepareRefineCapabilityEvidence).
  'refine/resolveRefineRoundDecision.mjs': readFileSync(join(LIB, 'refine', 'resolveRefineRoundDecision.mjs'), 'utf8'),
}

// A comment line that describes the lane in the PRESENT TENSE. A line that
// explicitly marks the term as historical ("the old opt-in default") is fine —
// that is a change record, not a claim about current behavior.
const HISTORICAL = /\b(old|former|formerly|previously|no longer|used to|retired|superseded)\b/i

function presentTenseClaims(source, termRe) {
  return source.split('\n')
    .filter((line) => line.trim().startsWith('//') || line.trim().startsWith('*'))
    .filter((line) => termRe.test(line))
    .filter((line) => !HISTORICAL.test(line))
}

describe('capability-fetch policy comments match the default-on architecture', () => {
  for (const [file, source] of Object.entries(SOURCES)) {
    it(`${file} does not describe the lane as an explicit opt-in in the present tense`, () => {
      expect(presentTenseClaims(source, /explicit opt-in|explicit opt in/i)).toEqual([])
    })

    it(`${file} does not describe the lane as inert by default in the present tense`, () => {
      expect(presentTenseClaims(source, /inert by default/i)).toEqual([])
    })
  }

  for (const [file, source] of Object.entries(SOURCES)) {
    it(`${file} states the opt-OUT / default-on behaviour positively (non-vacuous)`, () => {
      // Per file, not over the three joined: otherwise one file silently losing
      // its corrected wording still passes on its siblings' text.
      expect(source).toMatch(/opt-out|opt out|ON by default|default-on|default-ON/i)
    })
  }
})

describe('describeCapabilityFetchFailure names only reachable actions', () => {
  const rendered = {
    code: 'CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE',
    failures: [
      { tool: 'confluence-export', status: 'refused', reason: 'ambiguous', query_or_url: 'History List subscription' },
    ],
  }
  const body = describeCapabilityFetchFailure(rendered, {
    featureId: 'BCIN-8194',
    fetchRoot: '/tmp/fetch-root',
    reentry: '--resume',
  })

  it('does not tell the operator to wire the already-wired summarizer', () => {
    expect(body).not.toMatch(/wire the summarizer/i)
  })

  it('offers an action reachable when the wired summarizer itself fails', () => {
    // At least one of: inspect the selection/export diagnostics, fix
    // credentials, or narrow the legacy reference.
    expect(body).toMatch(/diagnostic|selection|export|credential|re-auth|narrow/i)
  })

  it('still names the receipt diagnostics and the leg-correct re-entry flag', () => {
    expect(body).toMatch(/reason=ambiguous/)
    expect(body).toMatch(/--resume/)
    expect(body).toMatch(/NEXT_ACTION/)
  })
})
