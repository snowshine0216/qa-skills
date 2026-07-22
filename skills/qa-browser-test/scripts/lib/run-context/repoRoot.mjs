import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))

export function resolveRepoRoot() {
  return process.env.QA_STRATEGY_TEST_REPO_ROOT
    ? resolve(process.env.QA_STRATEGY_TEST_REPO_ROOT)
    : resolve(MODULE_DIR, '../../../../..')
}
