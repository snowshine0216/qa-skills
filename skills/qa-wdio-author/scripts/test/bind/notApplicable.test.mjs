import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { confirmBind } from '../../lib/bind/confirmBind.mjs'
import { deriveBindRequirements } from '../../lib/bind/bindRequirements.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const DECLARED = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'declared-bind-map.json',
)

describe('confirmBind not_applicable', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-bind-na-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('closes SQL View / tc-shape bind without a map', async () => {
    const { requirements } = deriveBindRequirements(loadContractFixture('tc-shape'))
    expect(requirements).toEqual([])
    const result = await confirmBind({
      task: { bind_map: null },
      runDir,
      requirements,
    })
    expect(result).toEqual({ status: 'not_applicable' })
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
  })

  it('does not require --bind-map when requirements are empty', async () => {
    const { requirements } = deriveBindRequirements(loadContractFixture('tc-shape'))
    const result = await confirmBind({ task: {}, runDir, requirements })
    expect(result.status).toBe('not_applicable')
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
  })

  it('does not write bind_map.json when a CLI path is still supplied', async () => {
    const { requirements } = deriveBindRequirements(loadContractFixture('tc-shape'))
    const result = await confirmBind({
      task: { bind_map: null },
      bindMap: DECLARED,
      runDir,
      requirements,
    })
    expect(result).toEqual({ status: 'not_applicable' })
    expect(existsSync(join(runDir, 'bind_map.json'))).toBe(false)
  })

  it('does not treat a leftover dest file as a bind to complete', async () => {
    writeFileSync(join(runDir, 'bind_map.json'), '{}')
    const { requirements } = deriveBindRequirements(loadContractFixture('tc-shape'))
    const result = await confirmBind({
      task: { bind_map: DECLARED },
      runDir,
      requirements,
    })
    expect(result).toEqual({ status: 'not_applicable' })
  })
})
