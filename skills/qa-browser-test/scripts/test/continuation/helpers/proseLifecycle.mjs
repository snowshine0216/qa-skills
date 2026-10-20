import { expect } from 'vitest'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { readProgress } from '../../../lib/progress-tracking/progressRepository.mjs'
import { localApplicableRubrics, headerApplicableRubrics } from '../../../lib/review/reviewRubrics.mjs'
import { markUnitDispatched } from '../../../lib/unit-commit/runStageMarkDispatched.mjs'
import { commitCheck, commitUnit } from '../../../lib/unit-commit/atomicUnitCommit.mjs'

export async function fillPassingReviews(runDir, manifest) {
  const progress = await readProgress(runDir)
  for (const request of manifest.requests) {
    const { args } = request.dispatch
    expect(args.output_format).toBe('json')
    const hashes = JSON.parse(args.task.match(/"input_hashes":\s*(\{[\s\S]*?\n\s*\})/)[1])
    expect(hashes.checkpoint_presentation_sha256).toBe(progress.checkpointPresentationSha256)
    const header = request.target_id === 'header'
    const rubrics = header ? headerApplicableRubrics() : localApplicableRubrics()
    const target = header ? { kind: 'header' } : { kind: 'shard', shard_id: request.target_id }
    writeFileSync(args.output_file, JSON.stringify({ target, input_hashes: hashes,
      scores: Object.fromEntries(rubrics.map((rubric) => [rubric.id, 10])), findings: [], verdict: 'PASS' }))
  }
}

export async function fillApproval(runDir, manifest) {
  const progress = await readProgress(runDir)
  expect(manifest.checkpoint_presentation.sha256).toBe(progress.checkpointPresentationSha256)
  expect(manifest.snapshot_sha256).toBe(sha256Bytes(readFileSync(manifest.snapshot_path)))
  writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({ approved: true,
    snapshot_sha256: manifest.snapshot_sha256,
    checkpoint_presentation_sha256: manifest.checkpoint_presentation.sha256 }))
}

/** Simulate executor output through real admission, trusted check journal and terminal commit. */
export async function commitPassingExecution(runDir, error, sessionOwnerDir) {
  const manifest = JSON.parse(readFileSync(error.manifestPath, 'utf8'))
  const progress = await readProgress(runDir)
  for (const request of manifest.requests) {
    const unitId = request.scenario_id ?? request.dispatch.env.QA_BROWSER_UNIT_ID
    const identity = { runDir, kind: 'scenario', unitId, attempt: request.generation, generation: request.generation }
    await markUnitDispatched({ ...identity, subagent: request.dispatch.agentName,
      manifestPath: error.manifestPath, session: request.dispatch.env.QA_BROWSER_PW_SESSION })
    for (const check of progress.coverageManifest.checks.filter((entry) => entry.unit_id === unitId)) {
      await commitCheck({ ...identity, checkId: check.check_id, status: 'pass',
        evidence: `Fixture observation: ${progress.checkpointPresentation.entries.find((entry) => entry.check_id === check.check_id).text}` })
    }
    const outputPath = request.dispatch.args.output_file
    writeFileSync(outputPath, JSON.stringify({ scenario_id: unitId, status: 'pass', steps_total: 1, steps_pass: 1,
      observations: [], lessons: [] }))
    await commitUnit({ ...identity, outputPath, agentName: request.dispatch.agentName, sessionOwnerDir })
    await assertCanonicalUsage(runDir)
  }
}

async function assertCanonicalUsage(runDir) {
  const progress = await readProgress(runDir)
  expect(readdirSync(join(runDir, 'test_progress/shards')).sort()).toEqual(progress.shards.map((s) => s.file).sort())
  const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
  for (const shard of progress.shards) {
    const label = `test-plan-shard-${shard.id}`
    const sidecar = JSON.parse(readFileSync(join(runDir, `${label}.usage.json`), 'utf8'))
    expect(sidecar.tokens_source).toBe('estimated_backfill')
    expect(sidecar.output_tokens).toBeGreaterThan(0)
    expect(usage.captured_keys).toContain(label)
    expect(usage.totals.output_tokens).toBeGreaterThanOrEqual(sidecar.output_tokens)
  }
}
