import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../../../../..')
const manifestPath = resolve(import.meta.dirname, '..', 'cases.json')
const campaignPath = resolve(import.meta.dirname, '..', 'campaigns', 'golden-backtest-v1', 'campaign.json')
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const digestAt = async path => createHash('sha256').update(await readFile(resolve(repoRoot, path))).digest('hex')

describe('plan-quality case manifest', () => {
  it('pins the approved three-case cohort without mutable execution state', async () => {
    const manifest = await readJson(manifestPath)
    expect(manifest.cases.map(({ case_id: id }) => id)).toEqual(['BCVE-6124', 'BCFR-4963', 'BCED-5432'])
    expect(manifest.defaults.diagnostic_lane).toBe('design_shadow')
    for (const record of manifest.cases) {
      expect(record).not.toHaveProperty('generation')
      expect(record).not.toHaveProperty('semantic_judges')
      expect(record).not.toHaveProperty('evaluation')
      const analysis = await readJson(resolve(repoRoot, record.defects.analysis_fixture_path))
      const earliest = [...analysis.internal_issues].sort((left, right) => Date.parse(left.created) - Date.parse(right.created))[0]
      expect(Date.parse(record.cutoff.first_internal_issue_created_utc) - Date.parse(record.cutoff.as_of)).toBe(1)
      expect(await digestAt(record.cutoff.evidence_path)).toBe(record.cutoff.evidence_sha256)
      expect(await digestAt(record.defects.analysis_fixture_path)).toBe(record.defects.analysis_fixture_sha256)
      expect(analysis).toMatchObject({ case_id: record.case_id, invocation: { feature_keys: [record.case_id], overall_status: 'completed' } })
      expect(earliest).toMatchObject({ key: record.cutoff.first_internal_issue, created_utc: record.cutoff.first_internal_issue_created_utc })
      expect(await digestAt(record.defects.report_path)).toBe(record.defects.report_sha256)
      expect(await digestAt(`${record.golden.bundle_path}/reference-plan.md`)).toBe(record.golden.reference_plan_sha256)
      expect(await digestAt(`${record.golden.bundle_path}/source-manifest.json`)).toBe(record.golden.source_manifest_sha256)
      expect(await digestAt(`${record.golden.bundle_path}/coverage-obligations.json`)).toBe(record.golden.coverage_obligations_sha256)
    }
  })

  it('pins the authorized canonical Figma source for each design-shadow case', async () => {
    const campaign = await readJson(campaignPath)
    expect(campaign.design_sources).toMatchObject({
      'BCVE-6124': {
        figma_url: 'https://www.figma.com/design/mNp0lQDETZCpLxQ30VLfG2/BCVE-6124-Release-Google-Map--V1--as-the-new-map-solution-within-the-Strategy-application?node-id=16-100&t=34J4vlXsQG5jLf0d-1',
      },
      'BCED-5432': {
        figma_url: 'https://www.figma.com/design/IkFSFORxVRX9yhvK5YUWzC/BCED-5432--Library--Allow-authors-to-enter-Change-Journal-comments-before-saving-changes-for-Dashbor?node-id=0-1&t=FOjAjZkfulqbVDnJ-1',
        figma_views: [
          'overview',
          'save-location-comments',
          'save-comments-only-dialog',
          'required-comment-enforcement',
          'application-comments-toggle',
          'application-enforcement-states',
        ],
      },
      'BCFR-4963': { figma_url: null },
    })
  })

  it('pins the operator-authorized feature decisions used by frozen QPO', async () => {
    const keys = ['BCVE-6124', 'BCFR-4963', 'BCED-5432']
    const paths = keys.map(key => resolve(repoRoot, 'skills/qa-plan-orchestrator/references/parity-map', `${key}.json`))
    const decisions = await Promise.all(paths.map(readJson))

    expect(decisions).toEqual([
      { schema_version: 1, feature_key: 'BCVE-6124', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' } },
      { schema_version: 1, feature_key: 'BCFR-4963', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' } },
      { schema_version: 1, feature_key: 'BCED-5432', entry: { feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required' } },
    ])
    const campaign = await readJson(campaignPath)
    await Promise.all(keys.map(async (key, index) => {
      expect(campaign.capture_contracts[key].research_selector_input.raw_decision).toBe(await readFile(paths[index], 'utf8'))
      expect(campaign.capture_contracts[key].research_selector_input.task.supplemental_confluence_jira_keys).toEqual([key])
    }))
  })
})
