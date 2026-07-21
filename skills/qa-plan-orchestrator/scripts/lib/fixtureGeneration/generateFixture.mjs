#!/usr/bin/env node
// Fixture generation CLI entrypoint (Batch 4 decomposition). Split into:
//   - fixtureSkillRoot.mjs      — shared skill-root resolution
//   - fixtureRunValidation.mjs  — assertCanonicalRunReady (is the source run fit to snapshot?)
//   - fixtureManifestPlan.mjs   — buildRepoGoldenPath/buildPhaseSnapshotPlan (what to copy)
//   - fixtureSnapshotWriter.mjs — createBaselineSnapshot/createPhaseSnapshots (copy it)
// This file keeps the orchestration (generateFixtureFromSourceRun), the CLI wrapper, and its
// deliberately-different main guard (see the D1 note below — do not harmonise with
// runPhase.mjs/refine.mjs's guard style).
import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { getSkillRoot } from './fixtureSkillRoot.mjs'
import { assertNonEmptyFile, assertCanonicalRunReady } from './fixtureRunValidation.mjs'
import { buildRepoGoldenPath, buildFixtureRoot, buildPhaseSnapshotPlan } from './fixtureManifestPlan.mjs'
import { createBaselineSnapshot, createPhaseSnapshots } from './fixtureSnapshotWriter.mjs'

export { buildRepoGoldenPath, assertCanonicalRunReady, buildPhaseSnapshotPlan }

export async function generateFixtureFromSourceRun({
  skillRoot = getSkillRoot(),
  featureId,
  sourceRunDir,
  generatedAt = new Date().toISOString(),
}) {
  await assertCanonicalRunReady({ featureId, sourceRunDir })
  const repoGoldenPath = buildRepoGoldenPath({ skillRoot, featureId })
  await assertNonEmptyFile(repoGoldenPath, 'Repo-local golden')

  const fixtureRoot = buildFixtureRoot(skillRoot, featureId)
  await rm(fixtureRoot, { recursive: true, force: true })

  const baselineDir = await createBaselineSnapshot({
    featureId,
    sourceRunDir,
    fixtureRoot,
    skillRoot,
    generatedAt,
    repoGoldenPath,
  })
  const phasePlan = await createPhaseSnapshots({
    featureId,
    sourceRunDir,
    fixtureRoot,
    baselineDir,
    skillRoot,
    generatedAt,
    repoGoldenPath,
  })

  return {
    featureId,
    fixtureRoot,
    phaseIds: phasePlan.map(({ phaseId }) => phaseId),
  }
}

function usage() {
  return 'Usage: node scripts/lib/generateFixture.mjs --source-run <path> <ISSUE_KEY>'
}

export async function generateFixtureCli(argv = process.argv.slice(2), options = {}) {
  const skillRoot = getSkillRoot(options.skillRoot)
  let featureId = ''
  let sourceRunDir = ''

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(`${usage()}\n`)
      return 0
    }
    if (arg === '--source-run') {
      sourceRunDir = String(argv[index + 1] || '').trim()
      index += 1
      continue
    }
    if (!arg.startsWith('-') && !featureId) {
      featureId = arg
      continue
    }
    throw new Error(`Unknown option: ${arg}`)
  }

  if (!sourceRunDir || !featureId) {
    throw new Error(`${usage()}\nError: --source-run and ISSUE_KEY are required`)
  }

  const result = await generateFixtureFromSourceRun({ skillRoot, featureId, sourceRunDir })
  process.stdout.write(`[fixture] Created baseline + ${result.phaseIds.length} phase packs under ${result.fixtureRoot}\n`)
  return 0
}

// D1 (discovered-defects.md): this raw process.argv[1] comparison silently no-ops when
// invoked through a symlink (file or directory) — left unfixed on purpose. Also note this
// guard's rejection branch is unconditionally process.exit(1) and does NOT consult
// error.code, unlike runPhase.mjs/refine.mjs. Do not harmonise the two guard styles.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  generateFixtureCli().then(
    (code) => process.exit(code),
    (error) => {
      process.stderr.write(`${error.message}\n`)
      process.exit(1)
    },
  )
}
