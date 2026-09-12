import { describe, expect, it } from 'vitest'
import { renderFeatureDetails } from '../../../static/render-feature-details.mjs'
import { renderMetrics } from '../../../static/render-metrics.mjs'
import { renderShell } from '../../../static/render-shell.mjs'
import { initialState } from '../../../static/state.mjs'

const features = {
  release: '25.12',
  cohortId: 'jira-release-25.12',
  caption: 'Feature details — Jira Release 25.12 · 2 features · unresolved means no Feature↔customer link yet; it is not no-known-escape.',
  rows: [
    {
      key: 'FEAT-1',
      summary: 'Library filter',
      release: '25.12',
      defectKeys: ['T-1', 'T-2'],
      outcome: 'unresolved',
    },
    {
      key: 'FEAT-2',
      summary: 'Export path',
      release: '25.12',
      defectKeys: ['T-3'],
      outcome: 'unresolved',
    },
  ],
  releases: ['25.12'],
}

describe('renderFeatureDetails', () => {
  it('renders real typed customer sources without presenting defect, other, or unknown as Features', () => {
    const html = renderFeatureDetails({
      ...features,
      customerSources: [
        { key: 'C-FEATURE', reportBuild: '25.12', state: 'same-release', source: { kind: 'feature', id: 'FEAT-1', release: '25.12' } },
        { key: 'C-DEFECT', reportBuild: '25.12', state: 'earlier-release', source: { kind: 'defect', id: 'DE123', release: '25.08' } },
        { key: 'C-OTHER', reportBuild: '25.12', state: 'source-release-unknown', source: { kind: 'other', id: 'config-rollout', release: null } },
        { key: 'C-UNKNOWN', reportBuild: '25.12', state: 'unknown', source: null },
        { key: 'C-LATER', reportBuild: '25.12', state: 'later-label', source: { kind: 'feature', id: 'FEAT-LATER', release: '25.13' } },
      ],
    }, initialState())
    expect(html).toMatch(/data-customer-source-lineage/)
    expect(html).toMatch(/C-FEATURE[\s\S]*Feature FEAT-1/)
    expect(html).toMatch(/C-DEFECT[\s\S]*Defect DE123/)
    expect(html).toMatch(/C-OTHER[\s\S]*Other config-rollout/)
    expect(html).toMatch(/C-UNKNOWN[\s\S]*Unknown source/)
    expect(html).toMatch(/C-LATER[\s\S]*Later label/)
    expect(html).not.toMatch(/Feature DE123/)
    expect(html).not.toMatch(/Feature config-rollout/)
  })

  it('renders two Feature rows with unresolved escape, dash churn, glossary, and a release chip', () => {
    const html = renderFeatureDetails(features, initialState())
    expect(html).toMatch(/data-feature-details/)
    expect(html).toMatch(/FEAT-1/)
    expect(html).toMatch(/FEAT-2/)
    expect(html).toMatch(/Library filter/)
    expect(html).toMatch(/Export path/)
    expect(html).toMatch(/<th>Key<\/th>/)
    expect(html).toMatch(/<th>Summary<\/th>/)
    expect(html).toMatch(/<th>Release<\/th>/)
    expect(html).toMatch(/<th>Accepted outcome<\/th>/)
    expect(html).toMatch(/<th>Defects<\/th>/)
    expect(html).toMatch(/<th>Captured PRs<\/th>/)
    expect(html).toMatch(/<th>Code churn<\/th>/)
    expect(html).toMatch(/unresolved/)
    expect(html).toMatch(/>2</)
    expect(html).toMatch(/>1</)
    expect(html).toMatch(/data-feature-churn>—/)
    expect(html).not.toMatch(/data-feature-churn>0/)
    expect(html).toMatch(/data-feature-prs>0/)
    expect(html).toMatch(/data-feature-release="25.12"/)
    expect(html).toMatch(/unresolved means no Feature↔customer link yet/)
    expect(html).toMatch(/not no-known-escape/)
    expect(html).not.toMatch(/data-issue-key/)
  })

  it('renders a finite churnLoc as the number and a sibling without loc as —', () => {
    const html = renderFeatureDetails({
      ...features,
      rows: [
        { ...features.rows[0], churnLoc: 1234 },
        { ...features.rows[1] },
      ],
    }, initialState())
    expect(html).toMatch(/data-feature-churn>1234/)
    expect(html).toMatch(/data-feature-churn>—/)
    expect(html).not.toMatch(/data-feature-churn>0/)
    expect(html).toMatch(/2\/2 features/)
    expect(html).toMatch(/churn from 1\/2 with diffs \(majority no\)/)
  })

  it('renders a PR count of 2 without inventing churn loc', () => {
    const html = renderFeatureDetails({
      ...features,
      rows: [{
        ...features.rows[0],
        prs: [
          { url: 'https://github.com/mstr-kiai/web-dossier/pull/1', owner: 'mstr-kiai', repo: 'web-dossier', number: 1 },
          { url: 'https://github.com/mstr-kiai/web-dossier/pull/2', owner: 'mstr-kiai', repo: 'web-dossier', number: 2 },
        ],
      }],
    }, initialState())
    expect(html).toMatch(/data-feature-prs>2/)
    expect(html).toMatch(/data-feature-churn>—/)
    expect(html).not.toMatch(/data-feature-churn>0/)
    expect(html).not.toMatch(/data-feature-churn>2/)
  })

  it('distinguishes a proposed escape from an accepted outcome and labels captured PR evidence', () => {
    const html = renderFeatureDetails({
      ...features,
      rows: [{ ...features.rows[0], outcome: 'proposed-escape', prs: [{ url: 'https://example.test/pr/1' }] }],
    }, initialState())
    expect(html).toMatch(/<th>Accepted outcome<\/th>/)
    expect(html).toMatch(/<th>Captured PRs<\/th>/)
    expect(html).toMatch(/data-feature-outcome="proposed">Proposed escape<\/td>/)
    expect(html).not.toMatch(/data-feature-outcome="accepted">Escape<\/td>/)
  })

  it('omits the section when the projection has no Feature sidecar', () => {
    expect(renderFeatureDetails(null, initialState())).toBe('')
    expect(renderFeatureDetails(undefined, initialState())).toBe('')
  })

  it('filters rows to the selected featureRelease chip', () => {
    const mixed = {
      release: '25.11',
      cohortId: 'jira-release-25.11',
      caption: '',
      rows: [
        {
          key: 'FEAT-A',
          summary: 'November',
          release: '25.11',
          defectKeys: [],
          outcome: 'unresolved',
        },
        {
          key: 'FEAT-B',
          summary: 'December',
          release: '25.12',
          defectKeys: ['T-9'],
          outcome: 'unresolved',
        },
      ],
      releases: ['25.11', '25.12'],
    }
    const html = renderFeatureDetails(mixed, { ...initialState(), featureRelease: '25.12' })
    expect(html).toMatch(/FEAT-B/)
    expect(html).not.toMatch(/FEAT-A/)
    expect(html).toMatch(/data-feature-release="25.11"/)
    expect(html).toMatch(/data-feature-release="25.12"/)
    expect(html).toMatch(/Jira Release 25\.12/)
  })

  it('places Feature details in main after metrics', () => {
    const html = renderShell({
      strip: '',
      split: 'escalated',
      ranks: '',
      releases: '',
      rca: '<section data-rca></section>',
      metrics: renderMetrics([]),
      features: renderFeatureDetails(features, initialState()),
      findings: '',
      drawer: '',
    })
    const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? ''
    expect(main.indexOf('data-metrics')).toBeGreaterThan(-1)
    expect(main.indexOf('data-feature-details')).toBeGreaterThan(main.indexOf('data-metrics'))
  })
})
