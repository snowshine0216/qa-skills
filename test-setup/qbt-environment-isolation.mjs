import { afterAll, expect } from 'vitest'
import { fileURLToPath } from 'node:url'
import { isolateQbtEnvironment } from '../test-support/qbt-environment/isolation.mjs'

const cleanup = isolateQbtEnvironment({
  testPath: expect.getState().testPath,
  repoRoot: fileURLToPath(new URL('../', import.meta.url)),
})
afterAll(cleanup)
