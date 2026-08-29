import { describe, it, expect } from 'vitest'
import { buildFinalPlanHeader, reRenderClearedFigmaHeader } from '../../lib/final/finalPlanHeader.mjs'

const FULL_INPUTS = {
  featureId: 'BCDA-9155',
  task: {
    feature_id: 'BCDA-9155',
    primary_feature_id: 'BCDA-9155',
    seed_confluence_url: 'https://microstrategy.atlassian.net/wiki/spaces/~645481260/pages/6121718363/PV+Final',
    seed_figma_url: 'https://www.figma.com/design/QHYjo6l6ReA7HqAgkJYTyx',
    feature_summary: 'Open dashboard Personal View subscriptions in Library',
    confluence_page_title: 'Personal View Subscription — Final Solution',
    latest_draft_path: '/abs/path/drafts/qa_plan_phase6_r3.md',
  },
  run: {
    plan_generated_at: '2026-05-08T07:36:05Z',
  },
  jiraBaseUrl: 'https://strategyagile.atlassian.net',
  jiraIssueArtifactBody: '| Fix Versions | 26.06 |\n| Summary | Open dashboard Personal View… |',
}

describe('buildFinalPlanHeader', () => {
  it('produces a markdown table with all metadata rows when full inputs are available', () => {
    const result = buildFinalPlanHeader(FULL_INPUTS)
    expect(result).toContain('# Feature QA Plan — BCDA-9155')
    expect(result).toContain('| Feature ID | BCDA-9155 |')
    expect(result).toContain('| Jira | https://strategyagile.atlassian.net/browse/BCDA-9155 |')
    expect(result).toContain('| Target Release | 26.06 |')
    expect(result).toContain('Personal View Subscription — Final Solution')
    expect(result).toContain('https://www.figma.com/design/QHYjo6l6ReA7HqAgkJYTyx')
    expect(result).toContain('| Plan Generated | 2026-05-08T07:36:05Z |')
    expect(result).toContain('drafts/qa_plan_phase6_r3.md')
  })

  it('omits the UX/Figma row entirely when no figma url is set', () => {
    const inputs = { ...FULL_INPUTS, task: { ...FULL_INPUTS.task, seed_figma_url: null } }
    const result = buildFinalPlanHeader(inputs)
    expect(result).not.toContain('UX / Figma')
    expect(result).toContain('| Feature ID | BCDA-9155 |')
  })

  it('omits the Design Document row when no confluence url is set', () => {
    const inputs = { ...FULL_INPUTS, task: { ...FULL_INPUTS.task, seed_confluence_url: null, confluence_page_title: null } }
    const result = buildFinalPlanHeader(inputs)
    expect(result).not.toContain('Design Document')
  })

  it('escapes pipe characters in summary so they do not break the table', () => {
    const inputs = {
      ...FULL_INPUTS,
      task: { ...FULL_INPUTS.task, feature_summary: 'A | B | C' },
    }
    const result = buildFinalPlanHeader(inputs)
    expect(result).toContain('A \\| B \\| C')
  })

  it('omits Target Release row when jira artifact body has no Fix Versions row', () => {
    const inputs = { ...FULL_INPUTS, jiraIssueArtifactBody: '| Status | In Progress |' }
    const result = buildFinalPlanHeader(inputs)
    expect(result).not.toContain('Target Release')
  })

  it('falls back to "(unknown)" for Plan Generated when run.plan_generated_at is missing', () => {
    const inputs = { ...FULL_INPUTS, run: {} }
    const result = buildFinalPlanHeader(inputs)
    expect(result).toContain('| Plan Generated | (unknown) |')
  })

  it('renders frozen manifest provenance when the task is bound to frozen evidence', () => {
    const inputs = {
      ...FULL_INPUTS,
      task: {
        ...FULL_INPUTS.task,
        frozen_evidence: {
          manifest_path: '/fixtures/BCDA-9155/frozen-evidence-manifest.json',
          manifest_digest: 'a'.repeat(64), lane: 'cutoff_clean', trial: 2,
        },
      },
    }

    expect(buildFinalPlanHeader(inputs)).toContain(
      '| Frozen Evidence | cutoff_clean trial 2; manifest `/fixtures/BCDA-9155/frozen-evidence-manifest.json`; sha256 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa |',
    )
  })

  it('renders Operator extra keys from a non-empty stamp', () => {
    const inputs = {
      ...FULL_INPUTS,
      task: { ...FULL_INPUTS.task, operator_extra_keys: ['BCIN-9707'] },
    }
    expect(buildFinalPlanHeader(inputs)).toContain('| Operator extra keys | BCIN-9707 |')
  })

  it('joins two extra keys in stamp order with comma-space', () => {
    const inputs = {
      ...FULL_INPUTS,
      task: { ...FULL_INPUTS.task, operator_extra_keys: ['BCIN-9707', 'BCIN-1234'] },
    }
    expect(buildFinalPlanHeader(inputs)).toContain('| Operator extra keys | BCIN-9707, BCIN-1234 |')
  })

  it('omits the Operator extra keys row when the stamp is empty or missing', () => {
    expect(buildFinalPlanHeader(FULL_INPUTS)).not.toContain('Operator extra keys')
    const empty = {
      ...FULL_INPUTS,
      task: { ...FULL_INPUTS.task, operator_extra_keys: [] },
    }
    expect(buildFinalPlanHeader(empty)).not.toContain('Operator extra keys')
  })
})

describe('provisional banner', () => {
  it('renders a PROVISIONAL banner and omits the figma row when figma-pending', () => {
    const out = buildFinalPlanHeader({
      featureId: 'BCIN-8337',
      task: { seed_figma_url: 'https://figma/x', provisional: [{ kind: 'figma-pending', created_at: 'now' }] },
      run: { finalized_at: 'now' },
    })
    expect(out).toContain('PROVISIONAL — UX evidence pending')
    expect(out).not.toContain('UX / Figma')
  })
  it('renders the figma row normally when not provisional', () => {
    const out = buildFinalPlanHeader({ featureId: 'X', task: { seed_figma_url: 'https://figma/x' }, run: {} })
    expect(out).toContain('UX / Figma')
    expect(out).not.toContain('PROVISIONAL')
  })

  it('renders the figma row normally when provisional array holds a non-figma marker (delegates to hasFigmaPendingMarker)', () => {
    const out = buildFinalPlanHeader({
      featureId: 'X',
      task: { seed_figma_url: 'https://figma/x', provisional: [{ kind: 'confluence-pending', created_at: 'now' }] },
      run: {},
    })
    expect(out).toContain('UX / Figma')
    expect(out).not.toContain('PROVISIONAL')
  })

  it('does not throw and omits the figma row when task is undefined', () => {
    const out = buildFinalPlanHeader({ featureId: 'X', task: undefined, run: {} })
    expect(out).not.toContain('UX / Figma')
    expect(out).not.toContain('PROVISIONAL')
  })
})

// The refine follow-up: once a late Figma capture clears the figma-pending marker, the
// already-committed plan's deterministic header must lose the PROVISIONAL banner and gain
// the UX / Figma row — the two rows buildFinalPlanHeader keys off the marker. Rather than
// delimit the header table from the body's own adjacent `| Field | Value |` table, we
// reconstruct the OLD header (marker still present) and swap it for the NEW one only when
// it is an exact prefix, so the body is preserved byte-for-byte.
describe('reRenderClearedFigmaHeader', () => {
  const FEATURE_ID = 'BCIN-8337'
  const TASK_WITH_MARKER = {
    feature_id: FEATURE_ID,
    feature_summary: 'Enhance the advanced sorting capability in report and modern grid.',
    seed_confluence_url: 'https://microstrategy.atlassian.net/wiki/spaces/x/pages/1/Design',
    confluence_page_title: 'Advanced Sort Design',
    seed_figma_url: 'https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report',
    latest_draft_path: '/abs/drafts/qa_plan_phase6_r1.md',
    provisional: [{ kind: 'figma-pending', created_at: '2026-07-01T00:00:00.000Z' }],
  }
  const TASK_CLEARED = { ...TASK_WITH_MARKER, provisional: [] }
  const RUN = { plan_generated_at: '2026-07-12T05:21:30.681Z' }
  // The body starts with its OWN `| Field | Value |` feature-overview table, immediately
  // adjacent to the header (no blank separator) — mirrors real qa_plan_final.md files.
  const BODY = [
    '| Field | Value |',
    '| --- | --- |',
    '| Feature | Advanced Sort Editor |',
    '',
    '## Pre-Requisites',
    '',
    '- Cat',
    '    - Sub',
    '        - <P1> Existing scenario A',
    '',
  ].join('\n')

  function committedPlan(task) {
    return buildFinalPlanHeader({ featureId: FEATURE_ID, task, run: RUN }) + BODY
  }

  it('strips the PROVISIONAL banner and adds the UX / Figma row when the old header is an exact prefix', () => {
    const plan = committedPlan(TASK_WITH_MARKER)
    expect(plan).toContain('PROVISIONAL — UX evidence pending')
    expect(plan).not.toContain('UX / Figma')

    const result = reRenderClearedFigmaHeader({
      plan,
      featureId: FEATURE_ID,
      taskWithMarker: TASK_WITH_MARKER,
      taskCleared: TASK_CLEARED,
      run: RUN,
    })

    expect(result.replaced).toBe(true)
    expect(result.plan).not.toContain('PROVISIONAL')
    expect(result.plan).toContain(`| UX / Figma | ${TASK_WITH_MARKER.seed_figma_url} |`)
  })

  it('preserves the body and every other header row byte-for-byte', () => {
    const plan = committedPlan(TASK_WITH_MARKER)
    const result = reRenderClearedFigmaHeader({
      plan,
      featureId: FEATURE_ID,
      taskWithMarker: TASK_WITH_MARKER,
      taskCleared: TASK_CLEARED,
      run: RUN,
    })

    // Body is untouched (adjacent feature-overview table + Pre-Requisites section + scenarios).
    expect(result.plan.endsWith(BODY)).toBe(true)
    // Non-marker header rows survive unchanged.
    expect(result.plan).toContain('| Feature Summary | Enhance the advanced sorting capability in report and modern grid. |')
    expect(result.plan).toContain('| Plan Generated | 2026-07-12T05:21:30.681Z |')
    expect(result.plan).toContain('| Source Draft | drafts/qa_plan_phase6_r1.md |')
    // Exactly equals a header rendered from the cleared task + the same body.
    expect(result.plan).toBe(committedPlan(TASK_CLEARED))
  })

  it('is a no-op (replaced:false, plan unchanged) when the old header is not an exact prefix', () => {
    // A hand-edited header (extra operator note row) means the reconstructed old header is
    // not a prefix — we must never rewrite a header we cannot exactly locate.
    const handEdited = committedPlan(TASK_WITH_MARKER).replace(
      '| Feature ID | BCIN-8337 |',
      '| Feature ID | BCIN-8337 |\n| Operator Note | hand-edited |',
    )
    const result = reRenderClearedFigmaHeader({
      plan: handEdited,
      featureId: FEATURE_ID,
      taskWithMarker: TASK_WITH_MARKER,
      taskCleared: TASK_CLEARED,
      run: RUN,
    })

    expect(result.replaced).toBe(false)
    expect(result.plan).toBe(handEdited)
  })
})
