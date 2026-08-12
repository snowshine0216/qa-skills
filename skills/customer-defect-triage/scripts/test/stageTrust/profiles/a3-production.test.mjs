import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { validEvidenceProfile } from '../../../lib/stageTrust/profiles.mjs'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

const files = ['observation-spawn.test.mjs', 'observation/schema-validation.test.mjs', 'observation-resume.test.mjs', 'triage-reducer.test.mjs']
  .map((name) => `skills/customer-defect-triage/scripts/test/${name}`)
const git = (revision) => spawnSync('git', ['rev-parse', revision], {
  cwd: process.cwd(), encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
}).stdout.trim()

it('accepts the stock four-file A3 reporter artifact and rejects duplicate assertion identities', {
  timeout: NODE_TIMEOUT_MS + 2 * SMALL_BINARY_TIMEOUT_MS + 5000,
}, async () => {
  const directory = await mkdtemp(resolve(process.cwd(), '.scratch-customer-defect-a3-'))
  const reportPath = `${directory}/vitest.json`
  try {
    const run = spawnSync('npx', ['vitest', 'run', ...files, '--reporter=json', `--outputFile=${reportPath}`], {
      cwd: process.cwd(), encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(run.status).toBe(0)
    const report = JSON.parse(await readFile(reportPath, 'utf8'))
    const commit = git('HEAD'), tree = git('HEAD^{tree}')
    expect([report.numPassedTests, report.numTotalTests]).toEqual([173, 173])
    expect(new Set(report.testResults.flatMap(({ assertionResults }) => assertionResults.map(({ fullName }) => fullName))).size).toBe(173)
    expect(validEvidenceProfile('stage2-a3-tests', JSON.stringify(report), commit, tree, 0, [], process.cwd())).toBe(true)
    const duplicate = structuredClone(report)
    duplicate.testResults[0].assertionResults.push(structuredClone(duplicate.testResults[0].assertionResults[0]))
    duplicate.numPassedTests += 1; duplicate.numTotalTests += 1
    expect(validEvidenceProfile('stage2-a3-tests', JSON.stringify(duplicate), commit, tree, 0, [], process.cwd())).toBe(false)
  } finally { await rm(directory, { recursive: true, force: true }) }
})
