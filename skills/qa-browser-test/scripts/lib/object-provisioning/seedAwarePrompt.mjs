// skills/qa-browser-test/scripts/lib/object-provisioning/seedAwarePrompt.mjs
// Slice 4 (Task 9) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: buildStage2SeedAwarePrompt and assertSeedEntriesPreserved,
// called from object-provisioning/depClassifierDispatch.mjs and
// depClassifierSeedAudit.mjs respectively — the dependency_classification stage,
// never initStage.mjs's runInit despite the declaration proximity in runStage.mjs.
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { buildDepClassifierPrompt } from './depClassifierBuilder.mjs'

// NOTE: inventoryQuery.mjs is imported lazily inside buildStage2SeedAwarePrompt (not at the
// top level) so the pipeline's other stages don't eagerly pull in the strategy-object-inventory +
// top-level lib/ deps — partial test fixtures (e.g. knowledge_save) don't ship those skills.
// Async: build the Stage 2 prompt, switching to audit-and-enrich mode when a normalized seed exists.
// Returns the prompt string. Exported for testing.
export async function buildStage2SeedAwarePrompt({ qaPlanText, issueKey, runDir, strategyTestRunDir, envInfo, repoRoot }) {
  const seedPath = join(runDir, 'objects_to_create.seed.normalized.json')
  let seed = null
  if (existsSync(seedPath)) {
    seed = await readJson(seedPath, null)
  }
  // Best-effort: seed reusable existing objects from strategy-object-inventory so the
  // classifier marks them created:true instead of re-creating them. Degrades to [] on any failure.
  // repoRoot is injectable for tests; production callers omit it -> resolved from git.
  // Lazy import: only the Stage-2 path needs the strategy-object-inventory + lib/ deps.
  const { resolveAndWriteInventoryReuse } = await import('./inventoryReuseManifest.mjs')
  const inventory = await resolveAndWriteInventoryReuse({
    issueKey,
    planText: qaPlanText,
    envInfo,
    repoRoot: repoRoot ?? resolveRepoRoot(),
    runDir,
  })
  const inventoryMatches = inventory.prompt_candidates
  return buildDepClassifierPrompt(qaPlanText, issueKey, runDir, { strategyTestRunDir, inventoryMatches }, envInfo, seed)
}

// Pure: throw when any seed entry is missing from the final output or was reclassified.
// Checks: (1) name still present, (2) source is still 'seed', (3) object_type unchanged,
// (4) entry remains in the same array (strategy_objects vs standalone_files).
// Caller handles retry.
export function assertSeedEntriesPreserved(seed, output) {
  const errors = []

  // Build lookup maps for output entries
  const outStrategyByName = new Map((output?.strategy_objects || []).map(e => [e.name, e]))
  const outStandaloneByName = new Map((output?.standalone_files || []).map(e => [e.name, e]))

  for (const e of (seed?.strategy_objects || [])) {
    if (!e.name) continue
    const out = outStrategyByName.get(e.name)
    if (!out) {
      if (outStandaloneByName.has(e.name)) {
        errors.push(`'${e.name}' was reclassified from strategy_objects to standalone_files`)
      } else {
        errors.push(`'${e.name}' dropped from strategy_objects`)
      }
      continue
    }
    if (out.source !== 'seed') {
      errors.push(`'${e.name}' source changed from 'seed' to '${out.source}'`)
    }
    if (e.object_type && out.object_type !== e.object_type) {
      errors.push(`'${e.name}' object_type changed from '${e.object_type}' to '${out.object_type}'`)
    }
  }

  for (const e of (seed?.standalone_files || [])) {
    if (!e.name) continue
    const out = outStandaloneByName.get(e.name)
    if (!out) {
      if (outStrategyByName.has(e.name)) {
        errors.push(`'${e.name}' was reclassified from standalone_files to strategy_objects`)
      } else {
        errors.push(`'${e.name}' dropped from standalone_files`)
      }
      continue
    }
    if (out.source !== 'seed') {
      errors.push(`'${e.name}' source changed from 'seed' to '${out.source}'`)
    }
  }

  if (errors.length > 0) {
    throw new Error(`seed_entry_dropped: ${errors.join('; ')}`)
  }
}
