import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from './proseLifecycle.fixtures.mjs'
import { refreshCheckpointResults } from '../../lib/progress-tracking/checkpointCredit.mjs'
import { appendCheckEvent } from '../../lib/coverage-contract/checkJournal.mjs'
import { checkpointPresentationSha256 } from '../../lib/test-plan/checkpointPresentation.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'

it.each(['unknown', 'mismatch'])('keeps conditional checks dormant despite %s presentation history', async compatibility => {
  const root = await mkdtemp(join(tmpdir(), 'conditional-report-credit-'))
  try {
    const context = proseFixture(), check = context.coverageManifest.checks[0]
    const manifest = { ...context.coverageManifest, checks: [{ ...check, status_kind: 'conditional' }] }
    const presentation = context.checkpointPresentation
    const provenance = { schema: 'qa-browser-checkpoint-execution-provenance/v1', format: 'prose-v1', generator_contract_version: 1,
      coverage_manifest_content_hash: manifest.content_hash, source_plan_sha256: context.sourcePlanSha256,
      checkpoint_presentation_sha256: checkpointPresentationSha256(presentation), checkpoint_description_sha256: sha256Bytes(presentation.entries[0].text), attempt_authority_sha256: 'd'.repeat(64) }
    const event = { check_id: check.check_id, status: 'conditional', ...(compatibility === 'mismatch' ? { presentation_provenance: provenance } : {}) }
    const directory = join(root, 'scenarios', check.unit_id)
    await mkdir(directory, { recursive: true })
    const path = join(directory, 'check_journal.json'), bytes = JSON.stringify(appendCheckEvent([], event))
    await writeFile(path, bytes)
    const progress = compatibility === 'unknown' ? context : { checkpointPresentation: null, parsed: { scenarios: [{ id: check.unit_id, credit_status: 'conditional' }] } }
    const result = await refreshCheckpointResults(root, manifest, [{ ...check, status: 'pass' }], progress)
    expect(result[0]).toMatchObject({ status: 'conditional', credit_status: 'conditional', presentation_compatibility: compatibility })
    expect(await readFile(path, 'utf8')).toBe(bytes)
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('drops stale cached prose credit when the current journal is missing, without inventing legacy PASS', async () => {
  const root = await mkdtemp(join(tmpdir(), 'missing-report-credit-'))
  try {
    const { coverageManifest } = proseFixture(), check = coverageManifest.checks[0]
    const cached = [{ ...check, status: 'pass', presentation_provenance: { historical: true } }]
    const before = JSON.stringify(cached)
    const rows = await refreshCheckpointResults(root, coverageManifest, cached, null)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ status: 'pending', credit_status: 'pending', presentation_compatibility: 'unobserved', presentation_provenance: null })
    expect(JSON.stringify(cached)).toBe(before)
  } finally { await rm(root, { recursive: true, force: true }) }
})
