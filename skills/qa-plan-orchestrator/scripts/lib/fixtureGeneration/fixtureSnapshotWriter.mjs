// Fixture filesystem copying (Batch 4 extraction from generateFixture.mjs) — the actual I/O
// side of fixture generation: copying baseline/phase files and writing the evidence/fixture
// manifests. Which files to copy is decided by fixtureManifestPlan.mjs; this module only
// executes that plan against disk.
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { computeCodeHash } from '../eval/evalFixtures.mjs'
import { listRelativeFiles } from './fixtureDirectoryHash.mjs'
import { buildPhaseSnapshotPlan } from './fixtureManifestPlan.mjs'

// The 6 facade entry points below used to be the whole hashed set: hashing
// each facade's own bytes was sufficient because each held its logic
// directly. Batches 3 and 4 hollowed workflowState.mjs, runtimeEnv.mjs, and
// contextRules.mjs into thin dispatchers over new leaf modules, and
// artifactLookup.mjs has always delegated part of its logic to
// artifactMetadataRules.mjs — none of that was reflected here, so editing
// e.g. runStateIO.mjs's saveState (the sole task.json/run.json write path)
// no longer changed generator_code_hash at all (pre-landing review finding,
// docs/2026-07-19-qa-plan-orchestrator-module-decomposition/progress.md).
//
// Fix: explicitly list each facade's full transitive relative-import closure
// (computed 2026-07-21 via test-support/qpo-ratchet/importGraph.mjs's
// extractSpecifiers/resolveSpecifier — see
// scripts/test/fixtureSnapshotWriter.test.mjs, which recomputes and asserts
// this list is still a superset of that closure for every facade below
// except runPhase.mjs).
//
// runPhase.mjs is intentionally NOT expanded to its transitive closure: it is
// still the pre-Batch-5-9 monolithic dispatcher (not a hollowed facade — its
// own bytes still hold most of its logic), and its closure reaches ~194 of
// ~228 files under scripts/lib. Including all of that would make every
// fixture go stale on almost any unrelated edit in this skill, which is the
// "pulls in half the tree" impracticality called out in the review — so it
// stays hashed directly, as it always was. Batches 5-9 must revisit this list
// when runPhase.mjs itself gets hollowed (see "Known work for Batch 9" in the
// progress doc above).
export const EVIDENCE_SOURCE_FILES = [
  'scripts/lib/runPhase.mjs',
  'scripts/lib/runtimeSetup/runtimeEnv.mjs',
  'scripts/lib/knowledge/wikiHelpers.mjs',
  'scripts/lib/artifact/artifactLookup.mjs',
  'scripts/lib/context/contextRules.mjs',
  // workflowState.mjs + runtimeEnv.mjs leaves (Batch 4)
  'scripts/lib/workflowState/draftDiscovery.mjs',
  'scripts/lib/evidence/explicitJiraKeys.mjs',
  'scripts/lib/workflowState/phaseOrder.mjs',
  'scripts/lib/runtimeSetup/repoRootDiscovery.mjs',
  'scripts/lib/workflowState/requestModel.mjs',
  'scripts/lib/workflowState/requestRequirementBuilders.mjs',
  'scripts/lib/workflowState/requestRequirements.mjs',
  'scripts/lib/workflowState/runStateIO.mjs',
  'scripts/lib/workflowState/runtimeInputNormalization.mjs',
  // S3: runStateIO.saveState folds the on-disk validation_history forward, so
  // this module is now in runtimeEnv.mjs's import closure.
  'scripts/lib/workflowState/validationHistory.mjs',
  'scripts/lib/runtimeSetup/runtimeSetupReport.mjs',
  'scripts/lib/runtimeSetup/sourceCommandRegistry.mjs',
  'scripts/lib/promptDrafting/phase5aReviewSeedEnv.mjs',
  'scripts/lib/workflowState/workflowStateDefaults.mjs',
  // contextRules.mjs leaves (Batch 3)
  'scripts/lib/context/contextEvidenceCompletenessContract.mjs',
  'scripts/lib/context/contextRequestFulfillmentContract.mjs',
  'scripts/lib/context/contextResearchIntegrityContract.mjs',
  'scripts/lib/context/contextRuntimeSetupContract.mjs',
  'scripts/lib/context/contextSourcePolicy.mjs',
  'scripts/lib/context/contextSpawnPolicyContract.mjs',
  'scripts/lib/context/requiredReferenceFetch.mjs',
  'scripts/lib/artifact/artifactMetadataRules.mjs',
  ...['scripts/lib/artifact/artifactTraceProjection.mjs', 'scripts/lib/artifact/artifactSiblingLineage.mjs', 'scripts/lib/sibling/manifest.mjs', 'scripts/lib/sibling/manifestRows.mjs', 'scripts/lib/sibling/canonicalJson.mjs'],
]

async function fileExists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function sha256File(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex')
}

async function copyRelativeFile({ sourceRoot, relPath, targetRoot, targetRelPath = relPath }) {
  const sourcePath = join(sourceRoot, relPath)
  const targetPath = join(targetRoot, targetRelPath)
  try {
    await mkdir(dirname(targetPath), { recursive: true })
    await copyFile(sourcePath, targetPath)
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Missing required fixture source file: ${sourcePath}`)
    }
    throw error
  }
}

async function writeBaselineEvidenceManifest({ baselineDir, featureId, generatedAt, skillRoot }) {
  const hashedSourceFiles = []
  for (const relPath of EVIDENCE_SOURCE_FILES) {
    if (await fileExists(join(skillRoot, relPath))) hashedSourceFiles.push(relPath)
  }

  const manifestFiles = []
  for (const relPath of await listRelativeFiles(baselineDir)) {
    if (relPath === 'evidence_manifest.json') continue
    manifestFiles.push({
      path: relPath,
      sha256: await sha256File(join(baselineDir, relPath)),
    })
  }

  const manifest = {
    generated_at: generatedAt,
    source_ticket: featureId,
    generator_version: '2.0.0',
    generator_code_hash: hashedSourceFiles.length > 0 ? await computeCodeHash(skillRoot, hashedSourceFiles) : '',
    source_files_hashed: hashedSourceFiles,
    files: manifestFiles,
  }

  await writeFile(join(baselineDir, 'evidence_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}

async function writePhaseFixtureManifest({ phaseDir, featureId, phaseId, sourceRunDir, generatedAt, skillRoot, expectedArtifacts }) {
  const wrapperPath = join(skillRoot, 'scripts', 'generate-fixture.sh')
  const manifest = {
    feature_id: featureId,
    phase_id: phaseId,
    source_run: sourceRunDir,
    generated_at: generatedAt,
    generator_code_hash: await fileExists(wrapperPath) ? await sha256File(wrapperPath) : '',
    expected_artifacts: expectedArtifacts,
  }
  await writeFile(join(phaseDir, 'fixture_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}

export async function createBaselineSnapshot({ featureId, sourceRunDir, fixtureRoot, skillRoot, generatedAt, repoGoldenPath }) {
  const baselineDir = join(fixtureRoot, 'baseline')
  await copyRelativeFile({ sourceRoot: sourceRunDir, relPath: 'task.json', targetRoot: baselineDir })
  await copyRelativeFile({ sourceRoot: sourceRunDir, relPath: 'run.json', targetRoot: baselineDir })

  for (const relPath of (await listRelativeFiles(join(sourceRunDir, 'context'))).map((path) => `context/${path}`)) {
    await copyRelativeFile({ sourceRoot: sourceRunDir, relPath, targetRoot: baselineDir })
  }

  await copyRelativeFile({
    sourceRoot: dirname(repoGoldenPath),
    relPath: `${featureId}.md`,
    targetRoot: join(baselineDir, 'expected'),
    targetRelPath: 'golden_qa_plan.md',
  })

  await writeBaselineEvidenceManifest({ baselineDir, featureId, generatedAt, skillRoot })
  return baselineDir
}

export async function createPhaseSnapshots({ featureId, sourceRunDir, fixtureRoot, baselineDir, skillRoot, generatedAt, repoGoldenPath }) {
  const phasePlan = await buildPhaseSnapshotPlan({ featureId, sourceRunDir })

  for (const { phaseId, input, expected } of phasePlan) {
    const phaseDir = join(fixtureRoot, 'phases', phaseId)
    const inputDir = join(phaseDir, 'input')
    const expectedDir = join(phaseDir, 'expected')

    for (const relPath of input) {
      if (relPath === 'evidence_manifest.json') {
        await copyRelativeFile({ sourceRoot: baselineDir, relPath, targetRoot: inputDir })
        continue
      }
      await copyRelativeFile({ sourceRoot: sourceRunDir, relPath, targetRoot: inputDir })
    }

    for (const relPath of expected) {
      if (relPath === 'golden_qa_plan.md') {
        await copyRelativeFile({
          sourceRoot: dirname(repoGoldenPath),
          relPath: `${featureId}.md`,
          targetRoot: expectedDir,
          targetRelPath: relPath,
        })
        continue
      }
      await copyRelativeFile({ sourceRoot: sourceRunDir, relPath, targetRoot: expectedDir })
    }

    await writePhaseFixtureManifest({
      phaseDir,
      featureId,
      phaseId,
      sourceRunDir,
      generatedAt,
      skillRoot,
      expectedArtifacts: expected,
    })
  }

  return phasePlan
}
