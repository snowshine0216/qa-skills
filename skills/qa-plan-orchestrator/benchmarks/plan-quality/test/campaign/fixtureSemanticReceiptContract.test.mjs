import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { command, config, fixtureDir, invoke } from './campaignCliProcessSupport.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const common = ['--campaign', config.id]
const attempt = command('evaluate', 1)
const receiptPath = output => join(output, 'evaluations/BCVE-6124/cutoff_clean/trial-1/attempt-1/semantic-receipts.json')
const issuedPath = output => join(output, 'evaluations/BCVE-6124/cutoff_clean/trial-1/attempt-1/issued-receipts.json')

const evaluateFixture = async output => {
  const env = { PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output }
  expect(invoke(env, ['prepare', ...common]).status).toBe(0)
  expect(invoke(env, command('run', 1)).status).toBe(0)
  expect(invoke(env, command('resume', 1)).status).toBe(0)
  expect(invoke(env, attempt).status).toBe(0)
  return env
}

const persistForgedReceipt = async ({ output, forge }) => {
  const path = receiptPath(output); const semantic = JSON.parse(await readFile(path, 'utf8'))
  const representative = semantic.receipts.find(row => row.judge === 'generated-vs-golden' && row.run === 1 && row.id === 'fixture-covered')
  forge(semantic.receipts.find(row => row.judge === representative.judge && row.run === representative.run && row.id === 'fixture-disagreement'))
  const bytes = JSON.stringify(semantic); await writeFile(path, bytes)
  const issued = JSON.parse(await readFile(issuedPath(output), 'utf8')); issued.semantic.digest = sha(bytes)
  await writeFile(issuedPath(output), JSON.stringify(issued))
}

describe('fixture semantic receipt group contract', () => {
  it.each([
    ['schema', row => { row.schema_version = 2 }], ['issuer', row => { row.issuer = 'forged' }], ['status', row => { row.status = 'pending' }],
    ['created', row => { row.created = false }], ['no-replace', row => { row.no_replace = false }], ['source', row => { row.source = '/forged' }],
    ['destination digest', row => { row.destination_digest = 'b'.repeat(64) }], ['source digest', row => { row.source_digest = 'b'.repeat(64) }],
    ['artifact path', row => { row.artifact = { ...row.artifact, path: '/forged/result.json' } }], ['artifact digest', row => { row.artifact = { ...row.artifact, digest: 'b'.repeat(64) } }],
  ])('rejects a forged non-representative fixture receipt %s after the issued digest is refreshed', async (_name, forge) => {
    const output = join(await mkdtemp(join(tmpdir(), 'fixture-semantic-contract-')), 'output'); const env = await evaluateFixture(output)
    await persistForgedReceipt({ output, forge })
    const result = invoke(env, ['report', ...common])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/semantic|receipt|archive/i)
  }, 270_000)
})
