import { describe, expect, it } from 'vitest'
import { COLLAPSE_HALT, renderCollapseHalt } from '../../lib/spine/collapseHaltDocument.mjs'
import { collectCollapseProposals } from '../../lib/spine/collapseProposals.mjs'
import { partitionCollapseProposals } from '../../lib/spine/collapseDecisionGate.mjs'

// The real 2026-07-28 BCIN-8194 dispute, in the shape the resolver emits it.
const PARITY_SPINE = {
  dimensions: [{
    id: 'subscription-localization-strings',
    values: [
      { value: "Library type-dropdown 'Snapshot' (msg 5543)", role: 'representative', class_id: 'localization-string' },
      {
        value: "Workstation type-column 'Snapshot' (msg 1193, PR-16260 unmerged)", role: 'collapsed',
        collapsed_into: "Library type-dropdown 'Snapshot' (msg 5543)", covered_by_class: 'localization-string',
        equivalence_status: 'verified', collapse_supports: 'shared-path',
        evidence_ids: ['PR-16260'], reason: 'same Snapshot label as the Library dropdown',
      },
      {
        value: "iOS 'Email Notification' (key EMAIL_NOTIFICATION)", role: 'collapsed',
        collapsed_into: "Library type-dropdown 'Snapshot' (msg 5543)", covered_by_class: 'localization-string',
        equivalence_status: 'unverified', evidence_ids: [], reason: 'assumed shared string table',
      },
    ],
  }],
}

const render = (spine, decisions = {}) => {
  const proposals = collectCollapseProposals(spine)
  return renderCollapseHalt({
    featureId: 'BCIN-8194',
    partition: partitionCollapseProposals({ proposals, decisions }),
  })
}

describe('the halt header', () => {
  const text = render(PARITY_SPINE)

  it('leads with the halt token and names the phase and feature', () => {
    expect(text.split('\n')[0]).toContain(COLLAPSE_HALT)
    expect(COLLAPSE_HALT).toBe('HALT_COLLAPSE_UNCONFIRMED')
    expect(text).toContain('PHASE: phase2_5')
    expect(text).toContain('FEATURE: BCIN-8194')
  })

  it('says what a collapse costs, so the question is answerable without prior context', () => {
    expect(text).toMatch(/coverage/i)
  })
})

describe('6.2 — a parity proposal shows both sides and its evidence', () => {
  const text = render(PARITY_SPINE)

  it('names the dimension and the exact key to answer with', () => {
    expect(text).toContain('subscription-localization-strings:localization-string')
  })

  it('names the representative — the side that would be KEPT', () => {
    expect(text).toContain("Library type-dropdown 'Snapshot' (msg 5543)")
  })

  it('names every member — the sides that would STOP being tested', () => {
    expect(text).toContain("Workstation type-column 'Snapshot' (msg 1193, PR-16260 unmerged)")
    expect(text).toContain("iOS 'Email Notification' (key EMAIL_NOTIFICATION)")
  })

  it('shows each member evidence, and says plainly when there is none', () => {
    expect(text).toContain('PR-16260')
    expect(text).toMatch(/no evidence/i)
  })

  it('flags it as cross-surface and lists the surfaces it spans', () => {
    expect(text).toMatch(/cross-surface/i)
    expect(text).toContain('Library')
    expect(text).toContain('Workstation')
    expect(text).toContain('iOS')
  })

  it('does not let a "verified" status read as an answer', () => {
    // The resolver called this verified and it was wrong. The document must not
    // present the resolver's own confidence as though it settled anything.
    expect(text).toMatch(/resolver'?s? (own )?claim|claimed by the resolver|not an answer/i)
  })
})

describe('6.7 — the claimed MECHANISM is on the page, not only in coverage_spine.json', () => {
  const text = render(PARITY_SPINE)

  // `collapse_supports` is the STRUCTURED basis for an equivalence claim
  // (valueEquivalence.COLLAPSE_SUPPORTS; fixtureFeasibilityGate blocks a
  // verified collapse without one). collapseProposals already carries it
  // through as `collapseSupports`. For a CROSS-SURFACE fold it is the field
  // that settles the question — "shared-path" is a claim about code that can
  // be checked, "common-oracle" only says two separate implementations are
  // expected to agree — so a document that omits it sends the operator to the
  // spine for the one fact they came for.
  it('renders the structured basis the resolver stamped', () => {
    expect(text).toContain('shared-path')
  })

  it('says what that basis actually asserts, so it can be falsified from the page', () => {
    expect(text).toMatch(/same code/i)
  })

  it('says plainly when a member offers no mechanism at all', () => {
    // The iOS member carries no collapse_supports. An empty field would read as
    // "not important"; the absence is itself the finding.
    expect(text).toMatch(/mechanism: NONE STATED/)
  })

  it('warns that a common-oracle basis does not survive a surface boundary', () => {
    const oracle = render({
      dimensions: [{
        id: 'labels',
        values: [
          { value: 'Library banner', role: 'representative', class_id: 'cls' },
          {
            value: 'Workstation banner', role: 'collapsed', collapsed_into: 'Library banner',
            covered_by_class: 'cls', equivalence_status: 'verified',
            collapse_supports: 'common-oracle', evidence_ids: ['PR-1'], reason: 'same wording',
          },
        ],
      }],
    })
    expect(oracle).toMatch(/common-oracle/)
    expect(oracle).toMatch(/separate implementations/i)
  })
})

describe('the next action', () => {
  const text = render(PARITY_SPINE)

  it('gives the exact command, with this proposal key already filled in', () => {
    expect(text).toContain('--confirm-collapse')
    expect(text).toContain("--confirm-collapse 'subscription-localization-strings:localization-string=reject'")
  })

  it('offers both verdicts and says what each means', () => {
    expect(text).toMatch(/accept/)
    expect(text).toMatch(/reject/)
  })

  it('names --resume as the follow-up', () => {
    expect(text).toContain('--resume')
  })
})

describe('an already-rejected proposal reads differently from an unanswered one', () => {
  const text = render(PARITY_SPINE, {
    'subscription-localization-strings:localization-string': {
      verdict: 'reject', rationale: 'each client reads a different message id',
      decided_by: 'bill', decided_at: '2026-07-30T00:00:00.000Z',
    },
  })

  it('reports it as already answered, not as a fresh question', () => {
    expect(text).toMatch(/already (been )?(answered|rejected)/i)
    expect(text).toContain('bill')
    expect(text).toContain('each client reads a different message id')
  })

  it('asks for a re-resolve rather than re-asking the question', () => {
    expect(text).toMatch(/re-?resolve/i)
    // Re-offering --confirm-collapse for a key already answered would invite the
    // operator to answer the same question twice.
    expect(text).not.toContain("--confirm-collapse 'subscription-localization-strings:localization-string=reject'")
  })
})

describe('a plain, single-surface proposal', () => {
  const text = render({
    dimensions: [{
      id: 'delivery',
      values: [
        { value: 'FTP', role: 'representative', class_id: 'cls' },
        {
          value: 'File', role: 'collapsed', collapsed_into: 'FTP', covered_by_class: 'cls',
          equivalence_status: 'verified', evidence_ids: ['CT10'], reason: 'same privilege branch',
        },
      ],
    }],
  })

  it('is listed too — every collapse is asked, not only the parity ones', () => {
    expect(text).toContain('delivery:cls')
    expect(text).toContain('File')
  })

  it('is not labelled cross-surface', () => {
    const section = text.slice(text.indexOf('delivery:cls'))
    expect(section).not.toMatch(/cross-surface/i)
  })
})
