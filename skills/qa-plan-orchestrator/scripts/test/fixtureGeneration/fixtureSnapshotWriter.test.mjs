// Guard test for the fixture-staleness evidence source list (pre-landing
// review finding, docs/2026-07-19-qa-plan-orchestrator-module-decomposition/
// progress.md). EVIDENCE_SOURCE_FILES in ../lib/fixtureSnapshotWriter.mjs is
// hashed by computeCodeHash to build evidence_manifest.json's
// generator_code_hash — the value run-eval.mjs compares against a live
// re-hash to decide whether a fixture is stale.
//
// Batch 4 hollowed workflowState.mjs (893 -> 57 lines) and runtimeEnv.mjs
// (270 -> 112 lines) into thin dispatchers over new leaf modules; Batch 3 had
// already done the same to contextRules.mjs. EVIDENCE_SOURCE_FILES was never
// updated, so real generator logic (e.g. runStateIO.mjs's saveState, the sole
// task.json/run.json write path) moved out from under the hash entirely —
// editing it no longer marks any fixture stale.
//
// This test reuses test-support/qpo-ratchet/importGraph.mjs (test-only
// dependency; production code never imports test-support) to compute each
// facade's actual transitive relative-import closure and asserts every
// closure member is present in EVIDENCE_SOURCE_FILES. runPhase.mjs is
// deliberately excluded from that assertion — see the dedicated test below.
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { extractSpecifiers, resolveSpecifier } from '../../../../../test-support/qpo-ratchet/importGraph.mjs'
import { EVIDENCE_SOURCE_FILES } from '../../lib/fixtureGeneration/fixtureSnapshotWriter.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..', '..')
const SKILL_PREFIX = 'skills/qa-plan-orchestrator/'

// Facades whose transitive closure is small enough to fully hash — every
// leaf they (transitively) import must appear in EVIDENCE_SOURCE_FILES.
// runPhase.mjs is handled separately below: it is still the pre-Batch-5-9
// monolithic dispatcher, not a hollowed facade, and its closure reaches the
// large majority of scripts/lib (see the dedicated test for the measurement).
const CLOSURE_CHECKED_FACADES = [
  'runtimeSetup/runtimeEnv.mjs',
  'workflowState/workflowState.mjs',
  'knowledge/wikiHelpers.mjs',
  'artifact/artifactLookup.mjs',
  'context/contextRules.mjs',
]

async function computeRelativeImportClosure(entryRepoRelPath) {
  const visited = new Set()
  const queue = [entryRepoRelPath]
  while (queue.length > 0) {
    const relPath = queue.shift()
    if (visited.has(relPath)) continue
    visited.add(relPath)
    const source = await readFile(join(REPO_ROOT, relPath), 'utf8')
    const specifiers = extractSpecifiers(source, relPath)
    const targets = [...specifiers.static, ...specifiers.reexport]
      .map((specifier) => resolveSpecifier(relPath, specifier))
      .filter((target) => target !== null)
    for (const target of targets) {
      if (!visited.has(target)) queue.push(target)
    }
  }
  return visited
}

describe('EVIDENCE_SOURCE_FILES covers every hollowed facade leaf', () => {
  const hashedSet = new Set(EVIDENCE_SOURCE_FILES.map((relPath) => `${SKILL_PREFIX}${relPath}`))

  for (const facade of CLOSURE_CHECKED_FACADES) {
    it(`closure of ${facade} is a subset of the hashed evidence source files`, async () => {
      const closure = await computeRelativeImportClosure(`${SKILL_PREFIX}scripts/lib/${facade}`)
      const missing = [...closure].filter((relPath) => !hashedSet.has(relPath)).sort()
      expect(missing).toEqual([])
    })
  }

  it('includes runStateIO.mjs — the proven silent-staleness-loss leaf', () => {
    // The reviewer proved this by mutating saveState's writeJsonAtomic(runPath,
    // run) call in runStateIO.mjs and showing computeCodeHash was unchanged
    // before this fix. runStateIO.mjs is workflowState.mjs's sole
    // loadState/saveState leaf.
    expect(EVIDENCE_SOURCE_FILES).toContain('scripts/lib/workflowState/runStateIO.mjs')
  })

  it('runPhase.mjs is intentionally excluded from the closure-subset guard (documented fallback)', async () => {
    // runPhase.mjs is NOT a hollowed facade — it still holds real orchestration
    // logic directly (thousands of lines) and its ~88 relative imports are
    // mostly long-independent validator/contract modules, not leaves recently
    // extracted out of itself. Its transitive closure nonetheless reaches the
    // large majority of scripts/lib because it is the central dispatcher that
    // every other module ultimately feeds into. Expanding EVIDENCE_SOURCE_FILES
    // to that whole closure would make every fixture go stale on almost any
    // unrelated edit in this skill — exactly the "pulls in half the tree"
    // impracticality the review anticipated — so runPhase.mjs stays hashed
    // directly (as it always was) instead. When Batches 5-9 hollow
    // runPhase.mjs the way Batch 3/4 hollowed the five facades above, this
    // same silent-coverage-loss risk returns for it and must be re-addressed
    // then (see "Known work for Batch 9" in
    // docs/2026-07-19-qa-plan-orchestrator-module-decomposition/progress.md).
    const closure = await computeRelativeImportClosure(`${SKILL_PREFIX}scripts/lib/runPhase.mjs`)
    expect(closure.size).toBeGreaterThan(100)
  })
})
