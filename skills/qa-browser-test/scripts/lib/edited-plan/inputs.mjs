import { access } from 'node:fs/promises'
import { basename, isAbsolute, resolve } from 'node:path'
import { loadDotenv } from '../../../../../lib/env.mjs'
import { resolveCredentialsEnvFile } from '../browser-session/credentialsSource.mjs'

const SAFE_SHARD = /^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/

export function assertInputs(runDir, shard) {
  if (!isAbsolute(runDir)) throw new Error('EDITED_PLAN_RUN_DIR_INVALID: absolute path required')
  if (!SAFE_SHARD.test(shard) || basename(shard) !== shard) {
    throw new Error(`EDITED_PLAN_SHARD_INVALID: ${shard}`)
  }
}

export async function resolveCredentials(explicit, owner) {
  if (explicit) {
    await access(explicit)
    const config = loadDotenv(resolve(explicit))
    const defines = Boolean(config.QA_LANE_1_USER && config.QA_LANE_1_PASS)
    return { path: resolve(explicit), config, defines }
  }
  const found = resolveCredentialsEnvFile({
    names: ['QA_LANE_1_USER', 'QA_LANE_1_PASS'], cwd: owner,
  })
  return { path: found.defines ? found.path : null, config: found.path ? loadDotenv(found.path) : {}, defines: found.defines }
}
