import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '../../../../..')
const manifestPath = resolve(import.meta.dirname, '..', 'cases.json')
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
})
