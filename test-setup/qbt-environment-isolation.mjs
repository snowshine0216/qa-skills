import { afterAll, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { isolateQbtEnvironment, isQbtTestCandidate } from '../test-support/qbt-environment/isolation.mjs'

const testPath = expect.getState().testPath
// Non-QBT jsdom files use client URLs; they must not reach Node root resolution.
if (isQbtTestCandidate(testPath)) {
  const cleanup = isolateQbtEnvironment({
    testPath,
    repoRoot: fileURLToPath(new URL('../', import.meta.url)),
  })
  afterAll(cleanup)
}
