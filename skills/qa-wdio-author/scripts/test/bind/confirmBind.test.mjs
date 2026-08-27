import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import { confirmBind } from '../../lib/bind/confirmBind.mjs'
import { deriveBindRequirements } from '../../lib/bind/bindRequirements.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const FIXTURE = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'declared-bind-map.json',
)
const FIXTURE_TEXT = readFileSync(FIXTURE, 'utf8')

function proseRequirements() {
  return deriveBindRequirements(loadContractFixture('prose-shape')).requirements
}

function emptyRequirements() {
  return deriveBindRequirements(loadContractFixture('tc-shape')).requirements
}

const throwsUsage = async (fn) => {
  try {
    await fn()
    throw new Error('expected UsageError')
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError)
    expect(error.code).toBe(1)
    return error
  }
}

describe('confirmBind', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-bind-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('reports not_applicable for empty contract requirements', async () => {
    const result = await confirmBind({
      task: { bind_map: null },
      runDir,
      requirements: emptyRequirements(),
    })
    expect(result).toEqual({ status: 'not_applicable' })
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
  })

  it('reports missing when prose-shape requirements have no CLI path', async () => {
    const result = await confirmBind({
      task: { bind_map: null },
      runDir,
      requirements: proseRequirements(),
    })
    expect(result).toEqual({
      status: 'missing',
      errors: ['--bind-map is required (no default)'],
    })
  })

  it('reports complete when the source is persisted and bind_map.json exists', async () => {
    writeFileSync(join(runDir, 'bind_map.json'), FIXTURE_TEXT)
    const result = await confirmBind({
      task: { bind_map: FIXTURE },
      runDir,
      requirements: proseRequirements(),
    })
    expect(result).toEqual({ status: 'complete' })
  })

  it('reports complete for the same CLI path when already persisted', async () => {
    writeFileSync(join(runDir, 'bind_map.json'), FIXTURE_TEXT)
    const result = await confirmBind({
      task: { bind_map: FIXTURE },
      bindMap: FIXTURE,
      runDir,
      requirements: proseRequirements(),
    })
    expect(result).toEqual({ status: 'complete' })
  })

  it('returns valid source text for a good map and does not write', async () => {
    const result = await confirmBind({
      task: { bind_map: null },
      bindMap: FIXTURE,
      runDir,
      requirements: proseRequirements(),
    })
    expect(result.status).toBe('valid')
    expect(result.sourcePath).toBe(FIXTURE)
    expect(result.sourceText).toBe(FIXTURE_TEXT)
    expect(result.value.targetFolder.id).toBe('0123456789ABCDEF0123456789ABCDEF')
    expect(result).not.toHaveProperty('password')
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
  })

  it('reports invalid JSON without stamping a path as valid', async () => {
    const source = join(runDir, 'bad.json')
    writeFileSync(source, '{')
    const result = await confirmBind({
      task: { bind_map: null },
      bindMap: source,
      runDir,
      requirements: proseRequirements(),
    })
    expect(result.status).toBe('invalid')
    expect(result.errors).toEqual(['bind-map is not valid JSON'])
    expect(result.sourcePath).toBe(source)
  })

  it('reports unreadable path with BIND_MAP_UNREADABLE', async () => {
    const missing = join(runDir, 'missing.json')
    const result = await confirmBind({
      task: { bind_map: null },
      bindMap: missing,
      runDir,
      requirements: proseRequirements(),
    })
    expect(result).toEqual({
      status: 'invalid',
      errors: ['--bind-map must exist and be readable'],
      sourcePath: missing,
    })
  })

  it('throws UsageError when a different invalid CLI path clashes after persist', async () => {
    writeFileSync(join(runDir, 'bind_map.json'), FIXTURE_TEXT)
    const bad = join(runDir, 'typo.json')
    writeFileSync(bad, '{')
    const error = await throwsUsage(() => confirmBind({
      task: { bind_map: FIXTURE },
      bindMap: bad,
      runDir,
      requirements: proseRequirements(),
    }))
    expect(error.message).toContain('--bind-map')
    expect(error.message).toMatch(/first persisted value wins/i)
    expect(error).not.toHaveProperty('status', 'invalid')
  })

  it('names a forbidden password key and does not echo the value', async () => {
    const source = join(runDir, 'secret.json')
    writeFileSync(source, JSON.stringify({
      ...JSON.parse(FIXTURE_TEXT),
      password: 'super-secret-xyz',
    }))
    const result = await confirmBind({
      task: { bind_map: null },
      bindMap: source,
      runDir,
      requirements: proseRequirements(),
    })
    expect(result.status).toBe('invalid')
    expect(result.errors.join('\n')).toMatch(/password/)
    expect(JSON.stringify(result)).not.toContain('super-secret-xyz')
  })

  it('reports oversize bind-map as invalid and does not persist', async () => {
    const source = join(runDir, 'huge.json')
    writeFileSync(source, 'x'.repeat(17))
    const result = await confirmBind({
      task: { bind_map: null },
      bindMap: source,
      runDir,
      requirements: proseRequirements(),
      maxBytes: 16,
    })
    expect(result.status).toBe('invalid')
    expect(result.errors.join('\n')).toMatch(/size|oversize|exceeds/i)
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
  })
})
