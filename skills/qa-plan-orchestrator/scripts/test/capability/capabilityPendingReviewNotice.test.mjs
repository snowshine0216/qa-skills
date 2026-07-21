import { describe, it, expect } from 'vitest'
import {
  buildCapabilityPendingReviewNoticeText,
  ensureCapabilityPendingReviewNotice,
  hasCapabilityPendingReviewNotice,
  applyCapabilityPendingReviewNotice,
} from '../../lib/capability/capabilityPendingReviewNotice.mjs'

const SLUG = 'capability-matrix-advanced-sort-a1b2c3d4'
const FEATURE_ID = 'BCIN-8337'
const PENDING = { slug: SLUG, path: `knowledge/domain/${SLUG}.md` }

const EXACT_NOTICE =
  `Capability article ${SLUG} is an UNREVIEWED draft (status: draft). ` +
  `Review knowledge/domain/${SLUG}.md. ` +
  `Promote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature ${FEATURE_ID} --slug ${SLUG}. ` +
  `Demote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature ${FEATURE_ID} --slug ${SLUG}.`

describe('buildCapabilityPendingReviewNoticeText — exact pinned string', () => {
  it('renders byte-for-byte the exact notice string from the plan', () => {
    expect(buildCapabilityPendingReviewNoticeText(PENDING, FEATURE_ID)).toBe(EXACT_NOTICE)
  })

  it('the promote/demote commands match capability-draft-admin.mjs\'s real CLI contract', () => {
    const text = buildCapabilityPendingReviewNoticeText(PENDING, FEATURE_ID)
    expect(text).toContain(`node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature ${FEATURE_ID} --slug ${SLUG}`)
    expect(text).toContain(`node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature ${FEATURE_ID} --slug ${SLUG}`)
  })

  it('a restored historical local draft and a freshly remote-built draft produce the byte-identical notice modulo slug (ADR 0025 §5 — one lifecycle, no origin field)', () => {
    const localPending = { slug: SLUG, path: `knowledge/domain/${SLUG}.md` }
    const remotePending = { slug: SLUG, path: `output/qa-plan-orchestrator/${FEATURE_ID}/context/capability_matrix_draft_${FEATURE_ID}.md` }
    // Different `path` (the one field that could carry an origin signal) —
    // the notice text never reads `path`, only `slug`, so both are identical.
    expect(buildCapabilityPendingReviewNoticeText(localPending, FEATURE_ID))
      .toBe(buildCapabilityPendingReviewNoticeText(remotePending, FEATURE_ID))
  })

  it('two different slugs produce structurally identical text (differing only in slug substitution)', () => {
    const a = buildCapabilityPendingReviewNoticeText({ slug: 'capability-matrix-alpha-11112222' }, FEATURE_ID)
    const b = buildCapabilityPendingReviewNoticeText({ slug: 'capability-matrix-beta-33334444' }, FEATURE_ID)
    const stripSlug = (text, slug) => text.split(slug).join('<SLUG>')
    expect(stripSlug(a, 'capability-matrix-alpha-11112222')).toBe(stripSlug(b, 'capability-matrix-beta-33334444'))
  })
})

describe('ensureCapabilityPendingReviewNotice — pendingReview null', () => {
  it('returns planText unchanged when pendingReview is null', () => {
    const plan = '# Plan\n\n- EndToEnd\n    * <P1> scenario\n'
    expect(ensureCapabilityPendingReviewNotice(plan, null, FEATURE_ID)).toBe(plan)
  })
})

describe('ensureCapabilityPendingReviewNotice — injection into an existing "- Out of Scope / Assumptions" bullet section (real qa_plan_final.md convention)', () => {
  it('injects the notice as a child bullet immediately under the existing top-level bullet section', () => {
    const plan = [
      '# Plan',
      '',
      '- EndToEnd',
      '    * <P1> scenario',
      '',
      '- Out of Scope / Assumptions',
      '    - Some existing exclusion',
      '        * <P3> some scenario',
      '',
      '- Platform',
      '    * Workstation',
      '',
    ].join('\n')
    const result = ensureCapabilityPendingReviewNotice(plan, PENDING, FEATURE_ID)
    expect(result).toContain(EXACT_NOTICE)
    const lines = result.split('\n')
    const headingIndex = lines.findIndex((l) => l.trim() === '- Out of Scope / Assumptions')
    expect(headingIndex).toBeGreaterThan(-1)
    expect(lines[headingIndex + 1]).toBe(`    - ${EXACT_NOTICE}`)
    // Pre-existing content under the section is preserved, not clobbered.
    expect(result).toContain('Some existing exclusion')
    // Untouched sibling sections stay intact.
    expect(result).toContain('- Platform')
    expect(result).toContain('* Workstation')
  })
})

describe('ensureCapabilityPendingReviewNotice — heading-style tolerance (## / ### levels)', () => {
  it('injects under a ## Out of Scope / Assumptions markdown heading', () => {
    const plan = '# Title\n\n## Out of Scope / Assumptions\n- alpha\n- beta\n\n## Other\n'
    const result = ensureCapabilityPendingReviewNotice(plan, PENDING, FEATURE_ID)
    expect(result).toContain(EXACT_NOTICE)
    const headingIndex = result.split('\n').findIndex((l) => /^##\s+Out of Scope/i.test(l))
    expect(result.split('\n')[headingIndex + 1]).toBe(`    - ${EXACT_NOTICE}`)
  })

  it('injects under a ### Assumptions heading, case-insensitively', () => {
    const plan = '# Title\n\n### assumptions\n- alpha\n'
    const result = ensureCapabilityPendingReviewNotice(plan, PENDING, FEATURE_ID)
    expect(result).toContain(EXACT_NOTICE)
  })
})

describe('ensureCapabilityPendingReviewNotice — appends a new section when none exists', () => {
  it('appends a new "- Out of Scope / Assumptions" section carrying the notice', () => {
    const plan = '# Plan\n\n- EndToEnd\n    * <P1> scenario\n'
    const result = ensureCapabilityPendingReviewNotice(plan, PENDING, FEATURE_ID)
    expect(result).toContain('- Out of Scope / Assumptions')
    expect(result).toContain(EXACT_NOTICE)
    const lines = result.split('\n')
    const headingIndex = lines.findIndex((l) => l.trim() === '- Out of Scope / Assumptions')
    expect(lines[headingIndex + 1]).toBe(`    - ${EXACT_NOTICE}`)
  })
})

describe('ensureCapabilityPendingReviewNotice — idempotent', () => {
  it('calling twice with the same pendingReview does not duplicate the notice', () => {
    const plan = '# Plan\n\n- EndToEnd\n    * <P1> scenario\n'
    const once = ensureCapabilityPendingReviewNotice(plan, PENDING, FEATURE_ID)
    const twice = ensureCapabilityPendingReviewNotice(once, PENDING, FEATURE_ID)
    expect(twice).toBe(once)
    const occurrences = twice.split(EXACT_NOTICE).length - 1
    expect(occurrences).toBe(1)
  })

  it('survives repeated calls simulating phase 4b -> 5a -> 5b -> 6 -> finalize in sequence: never duplicates or drops the row', () => {
    let plan = '# Plan\n\n- EndToEnd\n    * <P1> scenario\n'
    const phases = ['phase4b', 'phase4c', 'phase5a', 'phase5b', 'phase6', 'finalize', 'refine']
    for (const _phase of phases) {
      plan = ensureCapabilityPendingReviewNotice(plan, PENDING, FEATURE_ID)
      const occurrences = plan.split(EXACT_NOTICE).length - 1
      expect(occurrences).toBe(1)
    }
    expect(plan).toContain(EXACT_NOTICE)
  })
})

describe('ensureCapabilityPendingReviewNotice — stale/different notice replacement', () => {
  it('replaces a notice for a different (stale) slug with the current one, never leaving two', () => {
    const staleSlug = 'capability-matrix-old-reference-99998888'
    const withStale = [
      '# Plan',
      '',
      '- Out of Scope / Assumptions',
      `    - Capability article ${staleSlug} is an UNREVIEWED draft (status: draft). Review knowledge/domain/${staleSlug}.md. Promote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature ${FEATURE_ID} --slug ${staleSlug}. Demote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature ${FEATURE_ID} --slug ${staleSlug}.`,
      '',
    ].join('\n')
    const result = ensureCapabilityPendingReviewNotice(withStale, PENDING, FEATURE_ID)
    expect(result).not.toContain(staleSlug)
    expect(result).toContain(EXACT_NOTICE)
    const occurrences = result.split('UNREVIEWED draft').length - 1
    expect(occurrences).toBe(1)
  })
})

describe('hasCapabilityPendingReviewNotice', () => {
  it('returns true when pendingReview is null (nothing required)', () => {
    expect(hasCapabilityPendingReviewNotice('anything', null, FEATURE_ID)).toBe(true)
  })
  it('returns false when the exact notice is absent', () => {
    expect(hasCapabilityPendingReviewNotice('# Plan\n', PENDING, FEATURE_ID)).toBe(false)
  })
  it('returns true when the exact notice is present', () => {
    const withNotice = ensureCapabilityPendingReviewNotice('# Plan\n', PENDING, FEATURE_ID)
    expect(hasCapabilityPendingReviewNotice(withNotice, PENDING, FEATURE_ID)).toBe(true)
  })
})

describe('applyCapabilityPendingReviewNotice — deterministic injection with a hard-fail backstop', () => {
  it('returns content unchanged when pendingReview is null', () => {
    const content = '# Plan\n'
    expect(applyCapabilityPendingReviewNotice(content, null, FEATURE_ID)).toBe(content)
  })

  it('deterministically injects the notice when pendingReview is set', () => {
    const content = '# Plan\n\n- EndToEnd\n    * <P1> scenario\n'
    const result = applyCapabilityPendingReviewNotice(content, PENDING, FEATURE_ID)
    expect(result).toContain(EXACT_NOTICE)
  })

  it('hard-fails (throws) if the notice is still absent after injection — never a silent gap', () => {
    const brokenInjector = () => 'content with no notice'
    expect(() => applyCapabilityPendingReviewNotice('# Plan\n', PENDING, FEATURE_ID, brokenInjector))
      .toThrow(/CAPABILITY_DRAFT_PENDING_REVIEW_NOTICE_MISSING/)
  })

  it('the hard-fail message names the real slug and feature so the operator can act on it', () => {
    const brokenInjector = () => 'content with no notice'
    try {
      applyCapabilityPendingReviewNotice('# Plan\n', PENDING, FEATURE_ID, brokenInjector)
      throw new Error('expected applyCapabilityPendingReviewNotice to throw')
    } catch (error) {
      expect(error.message).toContain(SLUG)
      expect(error.message).toContain(FEATURE_ID)
    }
  })
})
