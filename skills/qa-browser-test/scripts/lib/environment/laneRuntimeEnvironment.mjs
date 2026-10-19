import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'

// Runtime secrets are loaded at the boundary; the run retains endpoint/policy authority.
export async function readLaneRuntimeEnvironment(runDir, config = mergeConfig(process.env, loadDotenv())) {
  return { ...config, ...await readJson(join(runDir, 'context', 'environment.json'), {}) }
}
