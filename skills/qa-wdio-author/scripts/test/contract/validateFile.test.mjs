import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runValidateFile, USAGE } from '../../lib/contract/validateFile.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(HERE, '../../../../..')
const CLI = join(HERE, '../../lib/contract/validateFile.mjs')
const FIXTURES = join(HERE, 'fixtures')

function runCli(args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
  })
}

describe('runValidateFile', () => {
  it('exits 2 when the contract path is missing', () => {
    const lines = []
    const code = runValidateFile([], { log() {}, error(text) { lines.push(text) } })
    expect(code).toBe(2)
    expect(lines.join('\n')).toContain(USAGE)
  })
})

describe('validateFile CLI main guard', () => {
  it('exits 0 for a valid v2 contract', () => {
    const result = runCli([join(FIXTURES, 'v2-actionable.json')])
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/ok/)
  })

  it('exits 1 for an invalid v2 contract', () => {
    const result = runCli([join(FIXTURES, 'v2-purpose-only.json')])
    expect(result.status).toBe(1)
    expect(`${result.stdout}\n${result.stderr}`).toMatch(/procedure/)
  })

  it('exits 2 when invoked without a path', () => {
    const result = runCli([])
    expect(result.status).toBe(2)
    expect(`${result.stdout}\n${result.stderr}`).toContain(USAGE)
  })
})
