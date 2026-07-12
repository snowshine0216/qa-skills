import { describe, it, expect } from 'vitest'
import { buildFinalPlanHeader } from '../lib/finalPlanHeader.mjs'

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
    finalized_at: '2026-05-08T07:36:05Z',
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

  it('falls back to "(unknown)" for Plan Generated when run.finalized_at is missing', () => {
    const inputs = { ...FULL_INPUTS, run: {} }
    const result = buildFinalPlanHeader(inputs)
    expect(result).toContain('| Plan Generated | (unknown) |')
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
