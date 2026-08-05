import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateSnapshot } from '../../ablation-v4/lib/sourceSnapshot.mjs'
import { SOURCE_SNAPSHOT_SHA256, buildProfile, validateProfile } from './profileContract.mjs'
import { expandRegistry, validateMatrixInventory } from './matrixRegistry.mjs'

const benchmarkRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fixtureRoot = join(benchmarkRoot, 'fixtures')
const configRoot = join(benchmarkRoot, 'config')
const templatePath = join(benchmarkRoot, 'templates', 'qa-plan-coverage-boilerplate.md')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const json = (value) => `${JSON.stringify(value, null, 2)}\n`

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const writeJson = async (path, value) => writeFile(path, json(value), 'utf8')

async function fixtureViolations() {
  const baselines = await readJson(join(fixtureRoot, 'baselines.json'))
  const template = await readFile(templatePath)
  const baselineResults = await Promise.all(baselines.artifacts.map(async (artifact) => ({
    artifact, actual: sha256(await readFile(join(fixtureRoot, artifact.path))),
  })))
  const violations = baselineResults
    .filter(({ artifact, actual }) => artifact.sha256 !== actual)
    .map(({ artifact }) => `baseline digest mismatch: ${artifact.id}`)
  if (sha256(template) !== baselines.template.sha256) violations.push('template digest mismatch')
  const sourceSnapshot = await readFile(join(fixtureRoot, 'source', 'source_snapshot.json'), 'utf8')
  try {
    const snapshot = JSON.parse(sourceSnapshot)
    await validateSnapshot(snapshot, join(fixtureRoot, 'source'))
    if (snapshot.sha256 !== SOURCE_SNAPSHOT_SHA256) violations.push('source snapshot digest mismatch')
  } catch (error) {
    violations.push(error instanceof Error ? error.message : String(error))
  }
  return violations
}

export async function verifyFixtures() {
  const violations = await fixtureViolations()
  return Object.freeze({ ok: violations.length === 0, violations })
}

async function frozenInputs() {
  const [registryBytes, prompts, sourceSnapshot] = await Promise.all([
    readFile(join(configRoot, 'matrix-registry-v1.json')),
    readJson(join(configRoot, 'profile-prompts-v1.json')),
    readJson(join(fixtureRoot, 'source', 'source_snapshot.json')),
  ])
  return { registryBytes, registry: JSON.parse(registryBytes), prompts, sourceSnapshot }
}

async function copyRunInputs(runDir) {
  await Promise.all([
    cp(join(fixtureRoot, 'source', 'sources'), join(runDir, 'sources'), { recursive: true }),
    cp(join(fixtureRoot, 'source', 'source_snapshot.json'), join(runDir, 'source_snapshot.json')),
    cp(templatePath, join(runDir, 'qa-plan-coverage-boilerplate.md')),
    cp(join(configRoot, 'matrix-registry-v1.json'), join(runDir, 'matrix-registry-v1.json')),
  ])
}

export async function prepareExperiment({ outputRoot, profileId = 'static-s4', trialId, profileRevision = 1, cohortGeneration = 1 } = {}) {
  if (!outputRoot) throw new Error('outputRoot is required')
  if (!trialId) throw new Error('trialId is required')
  const fixtures = await verifyFixtures()
  if (!fixtures.ok) throw new Error(fixtures.violations.join('; '))
  const { registryBytes, registry, prompts, sourceSnapshot } = await frozenInputs()
  const profile = buildProfile({ profileId, profileRevision, cohortGeneration, prompts, matrixRegistryBytes: registryBytes })
  const profileViolations = validateProfile(profile)
  if (profileViolations.length > 0) throw new Error(profileViolations.join('; '))
  const inventory = expandRegistry(registry)
  const inventoryViolations = validateMatrixInventory(registry, inventory)
  if (inventoryViolations.length > 0) throw new Error(inventoryViolations.join('; '))
  const runDir = join(outputRoot, 'qa-plan-orchestrator-static-streamlined-v6', 'BCIN-8194', 'runs', trialId)
  await mkdir(dirname(runDir), { recursive: true })
  await mkdir(runDir)
  await copyRunInputs(runDir)
  await Promise.all([
    writeJson(join(runDir, 'profile.json'), profile),
    writeFile(join(runDir, 'profile.sha256'), `${profile.profile_sha256}\n`, 'utf8'),
    writeJson(join(runDir, 'matrix_inventory.json'), inventory),
    writeJson(join(runDir, 'prompts.json'), prompts),
  ])
  return Object.freeze({
    experiment_id: 'qpo-static-streamlined-v6', trial_id: trialId, run_dir: runDir,
    source_snapshot_sha256: sourceSnapshot.sha256, template_sha256: profile.template_sha256,
    matrix_registry_sha256: profile.matrix_registry_sha256, profile_sha256: profile.profile_sha256,
  })
}
