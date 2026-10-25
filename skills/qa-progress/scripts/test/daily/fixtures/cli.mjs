import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
const entrypoint = fileURLToPath(new URL('../../../run.mjs', import.meta.url))
export function operationProcess(space, operation, input, sourcePackage = { schema: 'qa-progress-source-package/v1' }, env = {}) {
  const child = spawnSync(process.execPath, [entrypoint, operation, '--input', space.file(input),
    '--fixture-root', join(space.root, 'store'),
    ...(['daily', 'collect'].includes(operation) ? ['--source-package', space.file(sourcePackage)] : [])], {
    cwd: space.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, QA_PLANS_ROOT: join(space.root, 'absent-plans'), QA_SKILLS_TELEMETRY: 'off',
      QA_PROGRESS_APPROVED_REVIEWER: 'fixture-owner', ...env },
  })
  expect(child.error).toBeUndefined()
  expect(child.status, child.stderr || child.stdout).toBe(0)
  return JSON.parse(child.stdout.trim())
}
export function dailyProcess(space, input, sourcePackage, env) {
  const result = operationProcess(space, 'daily', input, sourcePackage, env)
  return { result, report: JSON.parse(readFileSync(result.paths.reportPath)),
    collection: JSON.parse(readFileSync(join(result.paths.runDir, 'source/collection.json'))) }
}
