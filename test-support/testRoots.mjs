// Test-only path resolver. Production code MUST NOT import this module
// (docs/2026-07-19-qa-plan-orchestrator-drift-remediation/plan.md §3.2).
//
// Two problems it solves, both recurrences of the same root cause — a test that
// resolves a path from `process.cwd()` resolves a DIFFERENT path depending on
// whether the run started at the repository root (`npm test`) or inside a skill
// package (`cd skills/qa-plan-orchestrator && npm test`):
//
//   1. Every root here is derived from `import.meta.url`, so it is identical
//      under both invocations. Never use `process.cwd()` in a test path.
//   2. `QA_SKILLS_TEST_ROOT` lets the isolation gate
//      (test-support/tests/testRootIsolationGate.test.mjs) point the knowledge
//      and output roots at a throwaway temp tree WITHOUT renaming or hiding the
//      developer's real directories — concurrent test runs stay safe, and a
//      suite that secretly depends on developer catalog/output state fails
//      there even if it evades the static scanner.
//
// Unset (the normal case) => the real repository root.

import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// This file lives at <repo>/test-support/testRoots.mjs, so '..' is the repo root.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Absolute path of the repository root. Never cwd-dependent. */
export function repoRoot() {
  return REPO_ROOT
}

/**
 * The root that knowledge/output state is resolved against: the real repository
 * root normally, or an explicit temporary tree when QA_SKILLS_TEST_ROOT is set.
 * An empty/whitespace value is treated as unset so a stray `QA_SKILLS_TEST_ROOT=`
 * in a shell profile cannot silently redirect a suite to `/`.
 */
export function testRoot(env = process.env) {
  const override = env.QA_SKILLS_TEST_ROOT
  return typeof override === 'string' && override.trim() !== '' ? resolve(override.trim()) : REPO_ROOT
}

/** The knowledge corpus root (committed articles live under domain/, operational/, cross_functional/). */
export function knowledgeRoot(env = process.env) {
  return join(testRoot(env), 'knowledge')
}
