import { describe, expect, it } from 'vitest'
import { formFromItem } from '../../../static/overlay-state.mjs'
import { renderOverlayForm } from '../../../static/render-overlay-form.mjs'
import { renderOverlayShell } from '../../../static/render-overlay-shell.mjs'

const unlabeled = {
  key: 'BCFR-Z001',
  deliverySurface: [],
  capability: [],
  rcaClass: null,
  rcaGist: null,
  draft: null,
  source: { summary: 's', description: 'd', comments: [] },
}

const withDraft = {
  ...unlabeled,
  key: 'BCFR-A001',
  draft: {
    deliverySurface: ['Library-Prompt'],
    capability: ['export'],
    rcaClass: 'missed-test',
    rcaGist: 'Coverage missed the export filter.',
  },
}

const htmlFor = (item, extra = {}) => renderOverlayForm({
  item,
  form: formFromItem(item),
  blindRevealed: false,
  ...extra,
})

describe('renderOverlayForm draft banner', () => {
  it('shows data-draft-missing when draft is null and overlays are unlabeled', () => {
    const html = htmlFor(unlabeled)
    expect(html).toMatch(/data-draft-missing/)
    expect(html).toMatch(/draft-overlays/)
    expect(html).toMatch(/--resume/)
    expect(html).not.toMatch(/Library-Report/)
    expect(html).toMatch(/name="deliverySurface" value=""/)
    expect(html).toMatch(/name="capability" value=""/)
  })

  it('hides data-draft-missing when a draft is present', () => {
    const html = htmlFor(withDraft)
    expect(html).not.toMatch(/data-draft-missing/)
    expect(html).toMatch(/value="Library-Prompt"/)
  })

  it('labels RCA options with display names while values stay tokens', () => {
    const html = htmlFor(withDraft)
    expect(html).toMatch(/<option value="missed-test" selected>Missed existing test<\/option>/)
    expect(html).toMatch(/<option value="no-test">No coverage<\/option>/)
  })

  it('hides data-draft-missing when overlays are already labeled', () => {
    const html = htmlFor({
      ...unlabeled,
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
    })
    expect(html).not.toMatch(/data-draft-missing/)
  })
})

const exactTestItem = {
  ...unlabeled,
  key: 'BCFR-E001',
  assessment: {
    outcome: 'classified',
    testingGapSubtype: 'exact-test-not-run',
    sourceBundleDigest: 'e'.repeat(64),
  },
  evidence: {
    status: 'supported',
    plannedStatus: 'supported',
    executedStatus: 'partial',
    testingGapSubtype: 'exact-test-not-run',
    failedGate: 'plan-identity',
    sourceVersion: 'plan-v3',
    testedIdentity: 'tested-lib-a',
    deliveredIdentity: 'delivered-lib-a',
    nextAction: 'rerun-exact-test',
  },
}

const unknownItem = {
  ...unlabeled,
  key: 'BCFR-U001',
  assessment: {
    outcome: 'insufficient_evidence',
    testingGapSubtype: null,
    sourceBundleDigest: 'u'.repeat(64),
  },
  evidence: {
    status: 'unknown',
    plannedStatus: 'unknown',
    executedStatus: 'unknown',
    testingGapSubtype: null,
  },
}

const coverageAbsenceItem = {
  ...unlabeled,
  key: 'BCFR-N001',
  assessment: {
    outcome: 'classified',
    testingGapSubtype: 'no-test',
    sourceBundleDigest: 'n'.repeat(64),
  },
  evidence: {
    status: 'supported',
    plannedStatus: 'supported',
    executedStatus: 'unknown',
    testingGapSubtype: 'no-test',
  },
}

const conflictItem = {
  ...withDraft,
  key: 'BCFR-C001',
  decision: {
    deliverySurface: { state: 'proposed', effectiveValue: ['Library-Prompt'], currentlyVerified: false },
    capability: { state: 'proposed', effectiveValue: ['export'], currentlyVerified: false },
    rca: {
      state: 'conflicted',
      effectiveValue: 'spec-gap',
      currentlyVerified: false,
      conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
    },
  },
}

const blindItem = {
  ...withDraft,
  key: 'BCFR-B001',
  blind: true,
  evidence: {
    status: 'supported',
    testingGapSubtype: 'missed-test',
    provisionalScore: 0.81,
  },
}

describe('renderOverlayForm evidence packet', () => {
  it('distinguishes exact-test-not-run from coverage absence', () => {
    const exact = htmlFor(exactTestItem)
    expect(exact).toMatch(/data-testing-gap/)
    expect(exact).toMatch(/exact-test-not-run/)
    expect(exact).toMatch(/not coverage absence/)
    const absence = htmlFor(coverageAbsenceItem)
    expect(absence).toMatch(/data-testing-gap/)
    expect(absence).toMatch(/coverage absence/)
    expect(absence).not.toMatch(/exact-test-not-run/)
    expect(absence).toMatch(/no-test/)
  })

  it('shows unknown evidence status as unknown and never no-test', () => {
    const html = htmlFor(unknownItem)
    expect(html).toMatch(/data-evidence-status="unknown"/)
    const status = html.match(/data-evidence-status="unknown"[^>]*>([^<]*)/)?.[1] ?? ''
    expect(status).toMatch(/unknown/i)
    expect(status).not.toMatch(/no-test/)
    expect(html).not.toMatch(/data-failed-gate/)
    expect(html).not.toMatch(/data-next-action/)
  })

  it('renders failed gate, identities, and next action on the evidence packet', () => {
    const html = htmlFor(exactTestItem)
    expect(html).toMatch(/data-failed-gate="plan-identity"/)
    expect(html).toMatch(/data-source-version="plan-v3"/)
    expect(html).toMatch(/data-tested-identity="tested-lib-a"/)
    expect(html).toMatch(/data-delivered-identity="delivered-lib-a"/)
    expect(html).toMatch(/data-next-action="rerun-exact-test"/)
    expect(html).toMatch(/plan-identity/)
    expect(html).toMatch(/plan-v3/)
    expect(html).toMatch(/tested-lib-a/)
    expect(html).toMatch(/delivered-lib-a/)
    expect(html).toMatch(/rerun-exact-test/)
  })
})

describe('renderOverlayForm field review and conflict', () => {
  it('renders per-field accept / correct / unresolved controls', () => {
    const html = htmlFor(withDraft)
    for (const field of ['deliverySurface', 'capability', 'rca']) {
      expect(html).toMatch(new RegExp(`data-field-review="${field}"`))
    }
    expect(html).toMatch(/data-review-outcome="accept"/)
    expect(html).toMatch(/data-review-outcome="correct"/)
    expect(html).toMatch(/data-review-outcome="unresolved"/)
  })

  it('renders conflict prior, candidate, and evidenceChanged when rca is conflicted', () => {
    const html = htmlFor(conflictItem)
    expect(html).toMatch(/data-conflict/)
    expect(html).toMatch(/data-prior="spec-gap"/)
    expect(html).toMatch(/data-candidate="missed-test"/)
    expect(html).toMatch(/data-evidence-changed="true"/)
  })
})

describe('renderOverlayForm blind audit', () => {
  it('hides proposed rca class, gist, and confidence until judgment', () => {
    const hidden = htmlFor(blindItem)
    expect(hidden).toMatch(/data-blind-audit/)
    expect(hidden).not.toMatch(/data-field="rcaClass"/)
    expect(hidden).not.toMatch(/data-field="rcaGist"/)
    expect(hidden).not.toMatch(/data-confidence/)
    expect(hidden).not.toMatch(/0\.81/)
    const shown = htmlFor(blindItem, { blindRevealed: true })
    expect(shown).toMatch(/data-field="rcaClass"/)
    expect(shown).toMatch(/data-field="rcaGist"/)
    expect(shown).toMatch(/data-confidence/)
    expect(shown).toMatch(/0\.81/)
  })
})

describe('renderOverlayShell refresh banner', () => {
  it('shows paused copy when awaiting_assessment or full refresh is incomplete', () => {
    const paused = renderOverlayShell({
      queue: '',
      work: '',
      refreshStatus: 'awaiting_assessment',
      fullRefreshComplete: false,
    })
    expect(paused).toMatch(/data-refresh-status="awaiting_assessment"/)
    expect(paused).toMatch(/paused|pending|incomplete/i)
    const incomplete = renderOverlayShell({
      queue: '',
      work: '',
      refreshStatus: 'published',
      fullRefreshComplete: false,
    })
    expect(incomplete).toMatch(/data-refresh-status/)
    const quiet = renderOverlayShell({ queue: '', work: '' })
    expect(quiet).not.toMatch(/data-refresh-status/)
  })
})
