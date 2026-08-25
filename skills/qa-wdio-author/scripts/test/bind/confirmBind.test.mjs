import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import { confirmBind } from '../../lib/bind/confirmBind.mjs'

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'valid-bind-map.json')
const FIXTURE_TEXT = readFileSync(FIXTURE, 'utf8')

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

  it('reports missing when no CLI path and none persisted', async () => {
    const result = await confirmBind({ task: { bind_map: null }, runDir })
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
    })
    expect(result).toEqual({ status: 'complete' })
  })

  it('reports complete for the same CLI path when already persisted', async () => {
    writeFileSync(join(runDir, 'bind_map.json'), FIXTURE_TEXT)
    const result = await confirmBind({
      task: { bind_map: FIXTURE },
      bindMap: FIXTURE,
      runDir,
    })
    expect(result).toEqual({ status: 'complete' })
  })

  it('returns valid source text for a good map and does not write', async () => {
    const result = await confirmBind({
      task: { bind_map: null },
      bindMap: FIXTURE,
      runDir,
    })
    expect(result.status).toBe('valid')
    expect(result.sourcePath).toBe(FIXTURE)
    expect(result.sourceText).toBe(FIXTURE_TEXT)
    expect(result.value.project.id).toBe('0123456789ABCDEF0123456789ABCDEF')
    expect(result).not.toHaveProperty('password')
  })

  it('reports invalid JSON without stamping a path as valid', async () => {
    const source = join(runDir, 'bad.json')
    writeFileSync(source, '{')
    const result = await confirmBind({
      task: { bind_map: null },
      bindMap: source,
      runDir,
    })
    expect(result.status).toBe('invalid')
    expect(result.errors).toEqual(['bind-map is not valid JSON'])
    expect(result.sourcePath).toBe(source)
  })

  it('throws UsageError when a different invalid CLI path clashes after persist', async () => {
    writeFileSync(join(runDir, 'bind_map.json'), FIXTURE_TEXT)
    const bad = join(runDir, 'typo.json')
    writeFileSync(bad, '{')
    const error = await throwsUsage(() => confirmBind({
      task: { bind_map: FIXTURE },
      bindMap: bad,
      runDir,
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
    })
    expect(result.status).toBe('invalid')
    expect(result.errors.join('\n')).toMatch(/password/)
    expect(JSON.stringify(result)).not.toContain('super-secret-xyz')
  })
})
