// ADR 0021 / 0025 latest-amendment contracts (drift-remediation plan §4.3/§4.4/§5).
//
// Both ADRs carried statements that the implementation had already moved past.
// The fix is append-only by policy: historical rationale is never rewritten in
// place, so a correction is a NEW dated section and the stale text stays where
// it is as history.
//
// That policy creates the exact hazard these tests exist to catch: an obsolete
// passage is not detectable from its own text — nothing in ADR 0021 line 88 or
// ADR 0025 line 555 says "this is wrong now". So the tests do two things:
//
//   1. assert the CORRECTED decisions are present in the LATEST dated section,
//      which is the one a reader is meant to trust; and
//   2. assert that section appears AFTER the stale text it corrects, which is
//      what proves the correction was appended rather than history rewritten.
//
// Scoping matters: `opt-in` and `inert` are rejected only inside the latest
// section. Earlier amendments are free to keep using them — that is what makes
// them a record of what was once believed.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const ADR_DIR = join(repoRoot(), 'docs', 'adr')

const ADR_0021 = readFileSync(join(ADR_DIR, '0021-generate-all-then-compress-pipeline-inversion.md'), 'utf8')
const ADR_0025 = readFileSync(join(ADR_DIR, '0025-ask-once-feature-decisions-and-capability-applicability.md'), 'utf8')

// A dated correction is an `## Amendment (...)` or `## Correction (...)` heading.
// ADR 0021's amendments are interleaved with ordinary sections and its first one
// is undated, so "latest" is resolved by FILE ORDER, never by parsing a date.
const AMENDMENT_HEADING = /^##\s+(Amendment|Correction)\b/

function amendmentSections(markdown) {
  const lines = markdown.split('\n')
  const starts = []
  lines.forEach((line, i) => {
    if (AMENDMENT_HEADING.test(line)) starts.push(i)
  })
  return starts.map((start, idx) => {
    // A section runs to the next top-level `## ` heading, amendment or not.
    let end = lines.length
    for (let i = start + 1; i < lines.length; i += 1) {
      if (/^##\s/.test(lines[i])) { end = i; break }
    }
    return { start, end, heading: lines[start], body: lines.slice(start, end).join('\n'), index: idx }
  })
}

function latestAmendment(markdown) {
  const sections = amendmentSections(markdown)
  expect(sections.length, 'no amendment/correction sections found').toBeGreaterThan(0)
  return sections[sections.length - 1]
}

/**
 * The LATEST amendment that actually discusses `subjectRe`.
 *
 * Keying on "the last section in the file" would make every future append-only
 * amendment — on any unrelated subject — inherit the duty to restate these
 * corrections or fail the build. That would punish the very append-only policy
 * this suite exists to enforce. Instead: find the newest section that speaks to
 * the subject, and require the correction to live there.
 */
function latestAmendmentAbout(markdown, subjectRe) {
  const matching = amendmentSections(markdown).filter((s) => subjectRe.test(s.body))
  expect(matching.length, `no amendment discusses ${subjectRe}`).toBeGreaterThan(0)
  return matching[matching.length - 1]
}

function lineOf(markdown, needle) {
  const idx = markdown.split('\n').findIndex((l) => l.includes(needle))
  expect(idx, `expected to find the stale text: ${needle}`).toBeGreaterThan(-1)
  return idx
}

// ---- ADR 0021 -----------------------------------------------------------

describe('ADR 0021 — latest amendment records the sticky-mode correction', () => {
  const latest = latestAmendmentAbout(ADR_0021, /unstamped/i)

  it('states that an unstamped task means legacy', () => {
    expect(latest.body).toMatch(/unstamped/i)
    expect(latest.body).toMatch(/legacy/i)
  })

  it('states that the env var on an unstamped task warns but does not dispatch 4c', () => {
    expect(latest.body).toMatch(/FQPO_EXHAUSTIVE_DRAFT/)
    expect(latest.body).toMatch(/warn(ing|s)?/i)
    expect(latest.body).toMatch(/(does not|never) dispatch|skip(s|ping)? (phase )?4c/i)
  })

  it('states that the env flag seeds only the first stamp, before phase 4a', () => {
    expect(latest.body).toMatch(/seeds?\b[\s\S]{0,120}\bfirst\b/i)
    expect(latest.body).toMatch(/4a/)
  })

  it('is appended AFTER the superseded env-fallback text, not rewritten over it', () => {
    // The obsolete clause stays put as history.
    const staleLine = lineOf(ADR_0021, 'falling back to the env var only when no stamp exists yet')
    expect(latest.start).toBeGreaterThan(staleLine)
    // And the correction is not buried before an older amendment.
    expect(latest.start).toBeGreaterThanOrEqual(amendmentSections(ADR_0021)[0].start)
  })
})

// ---- ADR 0025 -----------------------------------------------------------

describe('ADR 0025 — latest amendment records the capability-lane correction', () => {
  const latest = latestAmendmentAbout(ADR_0025, /FQPO_ENABLE_CAPABILITY_FETCH/)

  it('states the capability-fetch flag is default-on', () => {
    expect(latest.body).toMatch(/FQPO_ENABLE_CAPABILITY_FETCH/)
    expect(latest.body).toMatch(/default-on|default ON|default-ON/)
  })

  it('states the summarizer is live-wired on BOTH the fresh phase-2.5 and refine legs', () => {
    expect(latest.body).toMatch(/2\.5/)
    expect(latest.body).toMatch(/refine/i)
  })

  it('bounds the cases in which the summarizer is inert', () => {
    // Inert is allowed here ONLY as an enumerated, conditional statement.
    expect(latest.body).toMatch(/lane is disabled|disabled/i)
    expect(latest.body).toMatch(/credential/i)
    expect(latest.body).toMatch(/multi-hit/i)
  })

  it('does not call the default-on lane opt-in, or claim it is inert by default', () => {
    // A correction has to QUOTE the wording it corrects, so a bare word ban
    // would make the correction unwritable. What is rejected is ASSERTING the
    // stale terms: every line that uses one must also mark it as refuted.
    // Granularity is the PARAGRAPH, not the line: these files are hard-wrapped
    // at ~100 columns, so a quotation and the sentence refuting it routinely
    // land on different lines.
    const REFUTES = /\b(stale|wrong|not opt-in|opt-\*\*out\*\*|opt-out|corrected?|contradicts?|as history|left in place|inverts|never|no longer)\b/i
    const asserted = latest.body.split(/\n\s*\n/)
      .filter((para) => /\bopt-in\b/i.test(para) || /inert by default/i.test(para))
      .filter((para) => !REFUTES.test(para))
    expect(asserted).toEqual([])

    // Non-vacuous: the replacement claims really are stated positively.
    expect(latest.body).toMatch(/opt-\*\*out\*\*|opt-out/i)
    expect(latest.body).toMatch(/inert only/i)
  })

  it('is appended AFTER the superseded opt-in text, not rewritten over it', () => {
    const staleLine = lineOf(ADR_0025, '`FQPO_ENABLE_CAPABILITY_FETCH` opt-in (the summarizer only engages')
    expect(latest.start).toBeGreaterThan(staleLine)
  })

  it('leaves the risk-accepted permissive-origin decision untouched', () => {
    // Explicitly out of scope for this correction.
    expect(ADR_0025).toMatch(/FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS/)
    expect(ADR_0025).toMatch(/risk[- ]accepted/i)
  })
})
