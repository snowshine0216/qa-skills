import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../../../../..')
const manifestPath = resolve(import.meta.dirname, '..', 'cases.json')
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const digestAt = async path => sha256(await readFile(resolve(repoRoot, path)))

describe('plan-quality case manifest', () => {
  it('pins four dedicated cases with an exact pre-defect cutoff', async () => {
    const manifest = await readJson(manifestPath)
    const cutoffEvidence = await readJson(resolve(repoRoot, manifest.cases[0].cutoff.evidence_path))
    const cutoffById = new Map(cutoffEvidence.cases.map(record => [record.case_id, record]))

    expect(manifest.cases.map(({ case_id: caseId }) => caseId)).toEqual([
      'BCVE-6124', 'BCFR-4963', 'BCVE-6862', 'BCED-5432',
    ])
    for (const testCase of manifest.cases) {
      const cutoff = testCase.cutoff
      const analysis = await readJson(resolve(repoRoot, testCase.defects.analysis_fixture_path))
      const internalIssues = analysis.internal_issues
      const earliest = [...internalIssues].sort((left, right) => Date.parse(left.created) - Date.parse(right.created))[0]

      expect(Date.parse(cutoff.first_internal_issue_created_utc) - Date.parse(cutoff.as_of)).toBe(1)
      expect(await digestAt(cutoff.evidence_path)).toBe(cutoff.evidence_sha256)
      expect(await digestAt(testCase.defects.analysis_fixture_path)).toBe(testCase.defects.analysis_fixture_sha256)
      expect(analysis).toMatchObject({
        case_id: testCase.case_id,
        invocation: {
          raw_input: testCase.case_id,
          route_kind: 'reporter_scope_single_key',
          feature_keys: [testCase.case_id],
          overall_status: 'completed',
        },
      })
      expect(internalIssues.length).toBeGreaterThan(0)
      expect(internalIssues.every(issue => ['bug', 'defect'].includes(issue.issue_type.toLowerCase()))).toBe(true)
      expect(internalIssues.every(issue => Date.parse(issue.created) === Date.parse(issue.created_utc))).toBe(true)
      expect(analysis.source_artifacts.jira_raw.sha256).toBe(cutoff.source_jira_raw_sha256)
      expect(analysis.defect_count).toBe(internalIssues.length)
      expect(analysis.final_report).toMatchObject({
        path: testCase.defects.report_path,
        sha256: testCase.defects.report_sha256,
        feature_key: testCase.case_id,
      })
      expect([...analysis.final_report.appendix_defect_keys].sort()).toEqual(
        internalIssues.map(({ key }) => key).sort(),
      )
      expect(earliest).toMatchObject({
        key: cutoff.first_internal_issue,
        created: cutoff.first_internal_issue_created,
        created_utc: cutoff.first_internal_issue_created_utc,
      })
      expect(cutoffById.get(testCase.case_id)).toMatchObject({
        as_of: cutoff.as_of,
        analysis_fixture_path: testCase.defects.analysis_fixture_path,
        source_jira_raw_sha256: cutoff.source_jira_raw_sha256,
        first_internal_issue: { key: cutoff.first_internal_issue },
        probe: { status: cutoff.probe_status },
      })
      expect(testCase.review_status).toBe('preliminary')
    }
  })

  it('pins each Golden bundle and dedicated defects-analysis final report by digest', async () => {
    const manifest = await readJson(manifestPath)

    for (const testCase of manifest.cases) {
      const golden = testCase.golden
      expect(await digestAt(`${golden.bundle_path}/reference-plan.md`)).toBe(golden.reference_plan_sha256)
      expect(await digestAt(`${golden.bundle_path}/source-manifest.json`)).toBe(golden.source_manifest_sha256)
      expect(await digestAt(`${golden.bundle_path}/coverage-obligations.json`)).toBe(golden.coverage_obligations_sha256)
      expect(testCase.defects.status).toBe('complete')
      expect(await digestAt(testCase.defects.report_path)).toBe(testCase.defects.report_sha256)
    }
  })

  it('keeps primary readiness separate from the optional later-Figma shadow lane', async () => {
    const manifest = await readJson(manifestPath)

    for (const testCase of manifest.cases) {
      expect(testCase.generation.primary).toMatchObject({ lane: 'cutoff_clean', status: 'not_run', trials: [] })
      expect(testCase.generation.shadow).toMatchObject({ lane: 'figma_shadow', status: 'not_run', trials: [] })
      const figma = testCase.figma_evidence
      if (figma.status === 'captured') {
        const provenance = await readJson(resolve(repoRoot, figma.provenance_fixture_path))
        expect(await digestAt(figma.provenance_fixture_path)).toBe(figma.provenance_fixture_sha256)
        expect(provenance).toMatchObject({
          case_id: testCase.case_id,
          source_run_id: figma.source_run_id,
          captured_at: figma.captured_at,
          source_artifacts: {
            figma_metadata: { sha256: figma.metadata_sha256 },
            frame_manifest: { sha256: figma.frame_manifest_sha256 },
          },
          frames: figma.frame_sha256.map(sha256 => ({ sha256 })),
        })
      } else {
        expect(figma).toMatchObject({
          status: 'not_captured_optional', source_run_id: null, captured_at: null,
          provenance_fixture_path: null, provenance_fixture_sha256: null,
        })
      }
      const expected = testCase.cutoff.probe_status === 'ok'
        ? 'not_evaluated_missing_generation'
        : 'invalid_cutoff_tree'
      expect(testCase.evaluation).toEqual({
        primary_status: expected,
        shadow_status: figma.status === 'captured'
          ? 'not_evaluated_missing_shadow_generation'
          : 'not_evaluated_missing_optional_figma',
        scored: false,
      })
    }
  })

  it('reserves two distinct archives for each semantic judge before reconciliation', async () => {
    const manifest = await readJson(manifestPath)

    for (const testCase of manifest.cases) {
      for (const judge of Object.values(testCase.semantic_judges)) {
        expect(judge.runs).toHaveLength(manifest.defaults.semantic_judge_runs_required)
        expect(new Set(judge.runs.map(run => run.run_id)).size).toBe(judge.runs.length)
        expect(new Set(judge.runs.map(run => run.archive_path)).size).toBe(judge.runs.length)
        expect(judge.runs.every(run => run.status === 'not_run' && run.output_sha256 === null)).toBe(true)
      }
    }
  })
})
