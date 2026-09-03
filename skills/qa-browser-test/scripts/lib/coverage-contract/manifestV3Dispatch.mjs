// skills/qa-browser-test/scripts/lib/coverage-contract/manifestV3Dispatch.mjs
// Coverage-contract v3's rollout gate and the manifest branch it owns, split out of
// manifestGeneration.mjs. Everything here is inert under the `off` rollback mode;
// the legacy v1/v2 path in manifestGeneration.mjs never observes this module.

import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveRolloutMode, consumeExecutionContract, buildV3Manifest } from './executionContractV3.mjs'
import { assertV3ManifestIntegrity } from './v3ManifestIntegrity.mjs'
import { assertManifestNotStale } from './manifestStaleGuard.mjs'
import { resolveClarificationForRun } from './clarificationClosure.mjs'

// I/O: Task 7 — the rollout gate for coverage-contract v3 (plan-constraints
// "Execution contract, scheduling, and run accounting"). Reads the rollout
// mode from `env` (default `enforce`), then — for shadow/enforce only — reads the
// run's qa_execution_contract.json sidecar plus the EXACT plan bytes and hands
// both to the pure consumption decision: absent sidecar falls back to legacy;
// a present invalid/digest-mismatched sidecar throws (fail closed). Mode `off`
// never reads the sidecar at all — that is the rollback position, and it never
// deletes artifacts.
export async function resolveExecutionContractForRun(runDir, env = process.env) {
  await resolveClarificationForRun(runDir, env)
  const mode = resolveRolloutMode(env)
  if (mode === 'off') return { mode, execute: 'legacy', contract: null, reason: 'rollout-off' }
  const contract = await readJson(join(runDir, 'context', 'qa_execution_contract.json'), null)
  const planPath = join(runDir, 'context', 'qa_plan_input.md')
  const planBytes = existsSync(planPath) ? await readFile(planPath) : null
  return consumeExecutionContract({ mode, contract, planBytes })
}

// I/O: Task 7 (coverage-contract v3) — the whole v3 branch, as a tri-state answer
// to "does v3 own this run's manifest?". `null` means the caller falls through to
// the legacy plan-derived expansion: that is what `off` produces (no contract at
// all) and also what `shadow` produces, after persisting the v3 manifest as a
// comparison sidecar on the way past while the legacy path keeps owning execution.
// `{ manifest }` means `enforce` with a validated sidecar — the sidecar is the SOLE
// source of the frozen manifest (version 3) and the legacy expansion never runs.
// On a resume the on-disk manifest is checked twice before being returned verbatim:
// for self-consistency (integrity), then against a fresh derivation (staleness).
// The two answer different questions, which is why both are here and in this order.
export async function resolveV3ManifestOutcome(runDir, env, manifestPath) {
  const consumption = await resolveExecutionContractForRun(runDir, env)
  if (!consumption.contract) return null

  const freshV3 = buildV3Manifest(consumption.contract)
  if (consumption.execute !== 'v3') {
    await writeJsonAtomic(join(runDir, 'coverage_contract_shadow.json'), freshV3)
    return null
  }

  const existingV3 = await readJson(manifestPath, null)
  if (existingV3) {
    assertV3ManifestIntegrity(existingV3)
    assertManifestNotStale(existingV3, freshV3)
    return { manifest: existingV3 }
  }
  await writeJsonAtomic(manifestPath, freshV3)
  return { manifest: freshV3 }
}
