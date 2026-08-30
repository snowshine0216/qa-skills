// Runtime setup orchestration entrypoint (Batch 4 decomposition). Split out of this
// previously-270-line module into focused leaves:
//   - sourceCommandRegistry.mjs — SOURCE_COMMANDS approval list + per-source-family checks
//   - runtimeSetupReport.mjs    — markdown rendering (pure)
//   - repoRootDiscovery.mjs     — repo-root marker-file walk
// This file keeps buildRuntimeSetup (the public entrypoint runPhase.mjs's phase0 calls) and
// the check_runtime_env.sh-facing CLI wrapper.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDefaultRunDir } from '../workflowState/runStateIO.mjs'
import { normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { evaluateRuntimeSetup } from '../context/contextRuntimeSetupContract.mjs'
import { checkSourceFamily, extractConfluencePageId, SOURCE_COMMANDS } from './sourceCommandRegistry.mjs'
import { buildRuntimeSetupMarkdown } from './runtimeSetupReport.mjs'
import { findRepoRoot } from './repoRootDiscovery.mjs'

// Task 2 (GitHub default-on): GitHub change-impact evidence is now a default source
// alongside Jira, not an opt-in family a caller had to name explicitly. Wraps
// normalizeRequestedSourceFamilies (string or array input, same normalization) and then
// guarantees 'github' is present exactly once — appended after whatever was requested,
// never displacing an already-present entry or duplicating it.
export function resolveRequestedSources({ requested } = {}) {
  const normalized = normalizeRequestedSourceFamilies(requested)
  const base = normalized.length > 0 ? normalized : ['jira']
  return base.includes('github') ? base : [...base, 'github']
}

function buildSetupEntries(requestedSources, repoRoot, { seedConfluenceUrl } = {}) {
  const supportingSources = new Set(
    normalizeRequestedSourceFamilies(process.env.FQPO_SUPPORTING_SOURCES || '')
  )
  const seedPageId = extractConfluencePageId(seedConfluenceUrl)
  return requestedSources.map((sourceFamily, index) => {
    const classifications = supportingSources.has(sourceFamily)
      ? ['primary', 'supporting']
      : ['primary']
    if (index === 0 && classifications.length === 0) {
      classifications.push('primary')
    }
    return checkSourceFamily(sourceFamily, repoRoot, classifications, { seedPageId })
  })
}

async function writeRuntimeSetupArtifacts({ outputDir, featureId, output, requestedSources, setupEntries, options }) {
  await writeFile(
    join(outputDir, `runtime_setup_${featureId}.json`),
    `${JSON.stringify(output, null, 2)}\n`,
    'utf8'
  )
  await writeFile(
    join(outputDir, `runtime_setup_${featureId}.md`),
    buildRuntimeSetupMarkdown(
      featureId,
      requestedSources,
      setupEntries,
      output.has_supporting_artifacts,
      output.failures,
      options
    ),
    'utf8'
  )
}

export async function buildRuntimeSetup(featureId, requestedSources, outputDir, options = {}) {
  const repoRoot = await findRepoRoot(options.cwd || process.cwd())
  await mkdir(outputDir, { recursive: true })
  const setupEntries = buildSetupEntries(requestedSources, repoRoot, {
    seedConfluenceUrl: options.seedConfluenceUrl,
  })

  const evaluation = evaluateRuntimeSetup({
    requestedSourceFamilies: requestedSources,
    setupEntries,
  })

  const output = {
    ok: evaluation.ok,
    feature_id: featureId,
    setup_entries: setupEntries,
    has_supporting_artifacts: evaluation.hasSupportingArtifacts,
    warnings: [],
    failures: evaluation.failures,
  }

  await writeRuntimeSetupArtifacts({ outputDir, featureId, output, requestedSources, setupEntries, options })

  return output
}

// Frozen runs have already validated and materialized their source-family
// records. Project those records into the ordinary runtime-setup contract; do
// not execute command probes that would reach live services.
export async function buildFrozenRuntimeSetup(featureId, requestedSources, outputDir, { runtime, classifications = [] } = {}) {
  const setupEntries = requestedSources.map((sourceFamily, index) => {
    const frozen = runtime?.families?.[sourceFamily]
    const primary = classifications.includes(sourceFamily) ? ['primary', 'supporting'] : ['primary']
    return {
      source_family: sourceFamily,
      approved_skill: SOURCE_COMMANDS[sourceFamily]?.approvedSkill || 'unknown',
      availability_validation: frozen?.status === 'frozen' ? 'frozen evidence manifest' : 'missing frozen evidence',
      auth_validation: frozen?.status === 'frozen' ? 'frozen evidence manifest' : 'missing frozen evidence',
      status: frozen?.status === 'frozen' ? 'pass' : 'blocked',
      route_approved: frozen?.status === 'frozen',
      blockers: frozen?.status === 'frozen' ? '—' : 'FROZEN_EVIDENCE_GAP',
      reference_classifications: index === 0 ? primary : primary,
    }
  })
  const evaluation = evaluateRuntimeSetup({ requestedSourceFamilies: requestedSources, setupEntries })
  const output = {
    ok: evaluation.ok, feature_id: featureId, setup_entries: setupEntries,
    has_supporting_artifacts: evaluation.hasSupportingArtifacts, warnings: [], failures: evaluation.failures,
  }
  await mkdir(outputDir, { recursive: true })
  await writeRuntimeSetupArtifacts({ outputDir, featureId, output, requestedSources, setupEntries, options: {} })
  return output
}

export async function runRuntimeSetupCli(argv = process.argv.slice(2)) {
  const [featureId, requestedSourcesArg, outputDirArg] = argv
  if (!featureId) {
    console.error('Usage: check_runtime_env.sh <feature-id> <requested-sources> [output-dir]')
    process.exit(1)
  }

  const requestedSources = resolveRequestedSources({ requested: requestedSourcesArg })
  const outputDir = outputDirArg || join(resolveDefaultRunDir(featureId), 'context')
  const result = await buildRuntimeSetup(featureId, requestedSources, outputDir)

  if (!result.ok) {
    for (const failure of result.failures) {
      console.error(`RUNTIME_SETUP_FAILED: ${failure}`)
    }
    process.exit(1)
  }

  console.log(`RUNTIME_SETUP_OK: ${join(outputDir, `runtime_setup_${featureId}.json`)}`)
}

const currentModulePath = fileURLToPath(import.meta.url)
const executedModulePath = process.argv[1] ? resolve(process.argv[1]) : ''

if (
  executedModulePath &&
  (
    currentModulePath === executedModulePath ||
    executedModulePath.endsWith('/runtimeEnv.mjs') ||
    executedModulePath.endsWith('\\runtimeEnv.mjs')
  )
) {
  await runRuntimeSetupCli()
}
