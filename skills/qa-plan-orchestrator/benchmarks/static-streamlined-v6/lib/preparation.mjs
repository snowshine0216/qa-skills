import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateSnapshot } from '../../ablation-v4/lib/sourceSnapshot.mjs'
import {
  CALL_SEQUENCES, PROFILE_IDENTITIES, SOURCE_SNAPSHOT_SHA256,
  buildProfile, validateProfile, validateProfilePromptBundle,
} from './profileContract.mjs'
import { expandRegistry, sourceEvidenceFromSnapshot, validateMatrixInventory, validateRegistryBytes } from './matrixRegistry.mjs'
import { PINNED_INPUTS_FILE, buildPinnedInputs } from './pinnedInputs.mjs'
import { buildGenerationPromptTemplates } from './prompts.mjs'

const benchmarkRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fixtureRoot = join(benchmarkRoot, 'fixtures')
const configRoot = join(benchmarkRoot, 'config')
const templatePath = join(benchmarkRoot, 'templates', 'qa-plan-coverage-boilerplate.md')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const json = (value) => `${JSON.stringify(value, null, 2)}\n`

export const BASELINE_CONTRACT = Object.freeze({
  schema_version: 1,
  template: Object.freeze({ path: '../templates/qa-plan-coverage-boilerplate.md', sha256: '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2' }),
  artifacts: Object.freeze([
    Object.freeze({ id: 'v4-control-plan', path: 'baselines/v4-control.md', sha256: '82c757119b50e799c72cefdcf427ee7ffd6d675ebd55808558acecc082352714' }),
    Object.freeze({ id: 'v4-template-only-plan', path: 'baselines/v4-template-only.md', sha256: '50c96773fcffcd8e82803898a030c2945d9e914211d4b4300edd266a5f535aed' }),
    Object.freeze({ id: 'v4-dynamic-plan', path: 'baselines/v4-dynamic.md', sha256: 'c65049c766a910540460cf9e94606d2b1fe03db93d46c8a7e08a855f961c8b1d' }),
    Object.freeze({ id: 'v5-cohort-summary', path: 'baselines/v5-cohort-summary.json', sha256: '9d0546818ae1acf5d52136585864463d6d641a9189a31b63b5bf8238f42229a0' }),
    Object.freeze({ id: 'v5-final-report', path: 'baselines/v5-final-report.md', sha256: 'fe5beafaad9e8c4c6cd8d448095cf3bd4cf1622d13e2e4f32e1cccf779717a5c' }),
  ]),
})

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const writeJson = async (path, value) => writeFile(path, json(value), 'utf8')
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

export function validateBaselineManifest(manifest) {
  return same(manifest, BASELINE_CONTRACT) ? [] : ['baseline manifest does not match the pinned artifact contract']
}

function validateProfileIdentityFixture(identities) {
  const expected = { profile_identity_schema_version: 1, ...PROFILE_IDENTITIES }
  return same(identities, expected) ? [] : ['profile identity fixture does not match the pinned revision contract']
}

async function fixtureViolations() {
  const baselines = await readJson(join(fixtureRoot, 'baselines.json'))
  const template = await readFile(templatePath)
  const baselineResults = await Promise.all(BASELINE_CONTRACT.artifacts.map(async (artifact) => ({ artifact, actual: sha256(await readFile(join(fixtureRoot, artifact.path))) })))
  const violations = [
    ...validateBaselineManifest(baselines),
    ...baselineResults.filter(({ artifact, actual }) => artifact.sha256 !== actual).map(({ artifact }) => `baseline digest mismatch: ${artifact.id}`),
  ]
  if (sha256(template) !== BASELINE_CONTRACT.template.sha256) violations.push('template digest mismatch')
  try {
    const snapshot = await readJson(join(fixtureRoot, 'source', 'source_snapshot.json'))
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
  const [registryBytes, prompts, sourceSnapshot, profileIdentities] = await Promise.all([
    readFile(join(configRoot, 'matrix-registry-v1.json')),
    readJson(join(configRoot, 'profile-prompts-v1.json')),
    readJson(join(fixtureRoot, 'source', 'source_snapshot.json')),
    readJson(join(configRoot, 'profile-identities-v1.json')),
  ])
  const sourceEvidence = await sourceEvidenceFromSnapshot(sourceSnapshot, (path) => readFile(join(fixtureRoot, 'source', 'sources', path)))
  return { registryBytes, registry: JSON.parse(registryBytes), prompts, sourceSnapshot, profileIdentityViolations: validateProfileIdentityFixture(profileIdentities), registryIdentityViolations: validateRegistryBytes(registryBytes), sourceEvidence }
}

async function copyRunInputs(runDir) {
  await Promise.all([
    cp(join(fixtureRoot, 'source', 'sources'), join(runDir, 'sources'), { recursive: true }),
    cp(join(fixtureRoot, 'source', 'source_snapshot.json'), join(runDir, 'source_snapshot.json')),
    cp(templatePath, join(runDir, 'qa-plan-coverage-boilerplate.md')),
    cp(join(configRoot, 'matrix-registry-v1.json'), join(runDir, 'matrix-registry-v1.json')),
    cp(join(configRoot, 'semantic-evaluator-prompt-v1.md'), join(runDir, 'semantic-evaluator-prompt-v1.md')),
    cp(join(configRoot, 'semantic-evaluator-rubric-v1.md'), join(runDir, 'semantic-evaluator-rubric-v1.md')),
    cp(join(fixtureRoot, 'baselines', 'v4-control.md'), join(runDir, 'semantic-reference-v4-control.md')),
  ])
}

export async function prepareExperiment({ outputRoot, profileId = 'static-s4', trialId, profileRevision = 3, cohortGeneration = 1 } = {}) {
  if (!outputRoot) throw new Error('outputRoot is required')
  if (!trialId) throw new Error('trialId is required')
  const fixtures = await verifyFixtures()
  if (!fixtures.ok) throw new Error(fixtures.violations.join('; '))
  const { registryBytes, registry, prompts, sourceSnapshot, profileIdentityViolations, registryIdentityViolations, sourceEvidence } = await frozenInputs()
  if (profileIdentityViolations.length > 0) throw new Error(profileIdentityViolations.join('; '))
  if (registryIdentityViolations.length > 0) throw new Error(registryIdentityViolations.join('; '))
  const promptTemplates = buildGenerationPromptTemplates(CALL_SEQUENCES[profileId] ?? [], prompts)
  const profile = buildProfile({
    profileId, profileRevision, cohortGeneration, prompts, promptTemplates, matrixRegistryBytes: registryBytes,
  })
  const profileViolations = [...validateProfile(profile), ...validateProfilePromptBundle(profile, promptTemplates)]
  if (profileViolations.length > 0) throw new Error(profileViolations.join('; '))
  const inventory = expandRegistry(registry, sourceEvidence)
  const inventoryViolations = validateMatrixInventory(registry, inventory, sourceEvidence)
  const contractViolations = inventoryViolations.filter((violation) => violation !== 'source_gap')
  if (contractViolations.length > 0) throw new Error(contractViolations.join('; '))
  const runDir = resolve(outputRoot, 'qa-plan-orchestrator-static-streamlined-v6', 'BCIN-8194', 'runs', trialId)
  await mkdir(dirname(runDir), { recursive: true })
  await mkdir(runDir)
  await copyRunInputs(runDir)
  await Promise.all([
    writeJson(join(runDir, 'profile.json'), profile), writeFile(join(runDir, 'profile.sha256'), `${profile.profile_sha256}\n`, 'utf8'),
    writeJson(join(runDir, 'matrix_inventory.json'), inventory), writeJson(join(runDir, 'prompts.json'), prompts),
    writeJson(join(runDir, 'prompt_templates.json'), promptTemplates),
  ])
  const pinnedPaths = [
    'profile.json', 'profile.sha256', 'source_snapshot.json', 'qa-plan-coverage-boilerplate.md',
    'matrix-registry-v1.json', 'matrix_inventory.json', 'prompts.json', 'prompt_templates.json',
    'semantic-evaluator-prompt-v1.md', 'semantic-evaluator-rubric-v1.md', 'semantic-reference-v4-control.md',
    ...sourceSnapshot.files.map((file) => `sources/${file.path}`),
  ]
  await writeJson(join(runDir, PINNED_INPUTS_FILE), await buildPinnedInputs(runDir, pinnedPaths))
  return Object.freeze({ experiment_id: 'qpo-static-streamlined-v6', trial_id: trialId, run_dir: runDir, source_snapshot_sha256: sourceSnapshot.sha256, template_sha256: profile.template_sha256, matrix_registry_sha256: profile.matrix_registry_sha256, profile_sha256: profile.profile_sha256 })
}
