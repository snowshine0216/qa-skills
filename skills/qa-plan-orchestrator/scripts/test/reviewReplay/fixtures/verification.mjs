import { spawnSync } from 'node:child_process'
import { chmod, lstat, mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { executionScenariosFromPlan } from "../../../lib/execution/executionPlanProjection.mjs"
import { buildSpineCoverageReceipt, canonicalJsonBytes, sha256 } from "../../../lib/spineEvidence/spineCoverageReceipt.mjs"
import { NODE_TIMEOUT_MS } from "../../../../../../test-support/childTimeouts.mjs"

const malformed = `- Core Functional Flows
    - Save behavior
    * <P1> Product case
            - Open the saved report and choose Save Filter.
                - Saved filter: appears in the destination folder.
        * <P1> Canonical claim case
            - Open the filter menu and choose Save selection.
                - Saved qualification: appears in the destination folder.
`

const canonical = `- Core Functional Flows
    - Save behavior
        * <P1> Saves filter
            - Open the report and choose Save Filter.
                - Saved filter: appears in the destination folder.
`

const derivedArtifacts = [
  'qa_plan_final.md', 'qa_clarification_closure.json', 'qa_automation_requirements.json',
  'fresh-change-impact.json', 'projection-receipt.json',
]

const safeStageName = `.verification-stage-${'a'.repeat(64)}-00000000-0000-4000-8000-000000000000`

async function json(path, value) {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, canonicalJsonBytes(value))
}

async function workspace() {
  const root = await mkdtemp(join(tmpdir(), 'verify-replay-'))
  const packet = join(root, 'authority', 'spine-packet')
  const values = {
    source_manifest: { schema: 'qpo-spine-source-manifest/v1', feature_id: 'TEST-1', sources: [] },
    obligations: { schema: 'qpo-spine-source-obligations/v1', feature_id: 'TEST-1', source_manifest_sha256: '', sources: [], obligations: [] },
    bindings: { bindings: [] }, spine: { feature_key: 'TEST-1', dimensions: [], interactions: [] },
    decision_snapshot: { presence: 'present', decisions: {} },
  }
  values.obligations.source_manifest_sha256 = sha256(canonicalJsonBytes(values.source_manifest))
  values.source_review = { feature_id: 'TEST-1', status: 'accepted', source_manifest_sha256: values.obligations.source_manifest_sha256,
    obligations_sha256: sha256(canonicalJsonBytes(values.obligations)), source_dispositions: [], missing_families: [], findings: [] }
  const reviewFields = { source_manifest: 'source_manifest_sha256', obligations: 'obligations_sha256', bindings: 'bindings_sha256',
    spine: 'spine_sha256', decision_snapshot: 'decisions_sha256', source_review: 'source_review_sha256' }
  values.spine_review = { feature_id: 'TEST-1', status: 'accepted', ...Object.fromEntries(Object.entries(reviewFields)
    .map(([role, field]) => [field, sha256(canonicalJsonBytes(values[role]))])) }
  const paths = Object.fromEntries(Object.keys(values).map((role) => [role, `context/${role}.json`]))
  const artifacts = {}
  for (const [role, value] of Object.entries(values)) {
    const bytes = canonicalJsonBytes(value)
    await json(join(packet, paths[role]), value)
    artifacts[role] = { path: paths[role], bytes }
  }
  const receipt = buildSpineCoverageReceipt({ featureId: 'TEST-1', artifacts })
  await json(join(packet, 'context', 'spine_coverage_receipt.json'), receipt)
  const brief = { risks: [] }
  await writeFile(join(root, 'qa_plan_review_candidate.md'), canonical)
  await json(join(root, 'spine_mapping.json'), {})
  await json(join(root, 'coverage_brief_candidate.json'), brief)
  const briefBytes = canonicalJsonBytes(brief)
  await json(join(root, 'evidence-manifest.json'), {
    schema: 'qa-plan-review-replay-evidence/v1', feature_id: 'TEST-1', frozen_files: [],
    spine_receipt: { path: 'authority/spine-packet/context/spine_coverage_receipt.json', packet_root: 'authority/spine-packet' },
    rebuilt_brief: { path: 'coverage_brief_candidate.json', sha256: sha256(briefBytes) },
  })
  const originalPlan = join(root, 'original-plan.md')
  await writeFile(originalPlan, 'original plan\n')
  await json(join(root, 'replay_state.json'), { schema: 'qa-plan-review-replay-state/v1', phase: 'draft-dispatch-ready',
    feature_id: 'TEST-1', reviewer_source: { root, path: 'original-plan.md', sha256: sha256('original plan\n') } })
  return root
}

export { malformed, canonical, derivedArtifacts, safeStageName, json, workspace }
