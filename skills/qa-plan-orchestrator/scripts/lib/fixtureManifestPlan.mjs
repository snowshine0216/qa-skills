// Fixture manifest planning (Batch 4 extraction from generateFixture.mjs) — decides WHICH
// files belong in each phase's input/expected set, without touching the filesystem beyond the
// existence checks needed to make that decision. Filesystem copying itself lives in
// fixtureSnapshotWriter.mjs.
import { join } from 'node:path'
import { stat } from 'node:fs/promises'
import { listRelativeFiles } from './fixtureDirectoryHash.mjs'
import { getSkillRoot } from './fixtureSkillRoot.mjs'

// Carried forward verbatim from generateFixture.mjs: unreferenced there too (grep finds only
// this definition, no call sites) — not removed here since dead-code removal is a
// behavior-adjacent decision this structural batch does not make inline.
const PHASE_IDS = ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']

async function fileExists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

export function buildRepoGoldenPath({ skillRoot = getSkillRoot(), featureId }) {
  return join(skillRoot, 'benchmarks', 'qa-plan-v2', 'goldens', `${featureId}.md`)
}

export function buildFixtureRoot(skillRoot, featureId) {
  return join(skillRoot, 'benchmarks', 'qa-plan-v2', 'fixtures', featureId)
}

function uniquePaths(paths = []) {
  return [...new Set(paths)]
}

async function buildBaseContextFiles(sourceRunDir, featureId) {
  const contextRoot = join(sourceRunDir, 'context')
  const excluded = new Set([
    `context/coverage_ledger_${featureId}.md`,
    `context/coverage_ledger_${featureId}.json`,
    `context/review_delta_${featureId}.md`,
    `context/review_notes_${featureId}.md`,
    `context/checkpoint_audit_${featureId}.md`,
    `context/checkpoint_delta_${featureId}.md`,
    `context/quality_delta_${featureId}.md`,
    `context/finalization_record_${featureId}.md`,
    `context/final_plan_summary_${featureId}.md`,
  ])
  return (await listRelativeFiles(contextRoot)).map((relPath) => `context/${relPath}`).filter((relPath) => !excluded.has(relPath))
}

export async function buildPhaseSnapshotPlan({ featureId, sourceRunDir }) {
  const baseContextFiles = await buildBaseContextFiles(sourceRunDir, featureId)
  const phase3Input = uniquePaths(['task.json', 'run.json', 'evidence_manifest.json', ...baseContextFiles])
  const phase3Expected = [`context/coverage_ledger_${featureId}.md`]
  if (await fileExists(join(sourceRunDir, `context/coverage_ledger_${featureId}.json`))) {
    phase3Expected.push(`context/coverage_ledger_${featureId}.json`)
  }

  const phase4aInput = uniquePaths([...phase3Input, ...phase3Expected])
  const phase4aExpected = ['drafts/qa_plan_phase4a_r1.md']

  const phase4bInput = uniquePaths([...phase4aInput, ...phase4aExpected])
  const phase4bExpected = ['drafts/qa_plan_phase4b_r1.md']

  const phase5aInput = uniquePaths([...phase4bInput, ...phase4bExpected])
  const phase5aExpected = [`context/review_delta_${featureId}.md`, `context/review_notes_${featureId}.md`]

  const phase5bInput = uniquePaths([...phase5aInput, ...phase5aExpected])
  const phase5bExpected = [`context/checkpoint_audit_${featureId}.md`, `context/checkpoint_delta_${featureId}.md`]

  const phase6Input = uniquePaths([...phase5bInput, ...phase5bExpected])
  const phase6Expected = ['golden_qa_plan.md']
  if (await fileExists(join(sourceRunDir, 'label_map.json'))) {
    phase6Expected.push('label_map.json')
  }

  const phase7Input = uniquePaths([...phase6Input, 'drafts/qa_plan_phase6_r1.md'])
  const phase7Expected = [
    'qa_plan_final.md',
    `context/finalization_record_${featureId}.md`,
    `context/final_plan_summary_${featureId}.md`,
  ]

  return [
    { phaseId: 'phase3', input: phase3Input, expected: phase3Expected },
    { phaseId: 'phase4a', input: phase4aInput, expected: phase4aExpected },
    { phaseId: 'phase4b', input: phase4bInput, expected: phase4bExpected },
    { phaseId: 'phase5a', input: phase5aInput, expected: phase5aExpected },
    { phaseId: 'phase5b', input: phase5bInput, expected: phase5bExpected },
    { phaseId: 'phase6', input: phase6Input, expected: phase6Expected },
    { phaseId: 'phase7', input: phase7Input, expected: phase7Expected },
  ]
}
