import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { assertSqliteRuntime, createProcessMutex, SUPPORTED_NODE_ENGINE } from '../../../lib/processMutex.mjs'
import { createProcessMutex as compatibilityProcessMutex } from '../lib/processMutex.mjs'

const readJson = relativePath => JSON.parse(readFileSync(new URL(`../../../${relativePath}`, import.meta.url), 'utf8'))

describe('process mutex runtime contract', () => {
  it('uses the shared lower-level implementation through the dashboard compatibility boundary', () => {
    expect(compatibilityProcessMutex).toBe(createProcessMutex)
  })

  it.each(['22.13.0', '22.22.2', '23.4.0', '24.0.0', '25.0.0'])(
    'accepts a Node runtime where node:sqlite is available without a flag: %s', version => {
      expect(() => assertSqliteRuntime(version)).not.toThrow()
    },
  )

  it.each(['22.0.0', '22.12.0', '23.3.0'])(
    'fails clearly before loading node:sqlite on an unsupported runtime: %s', version => {
      expect(() => assertSqliteRuntime(version)).toThrow(/DURABLE_MUTEX_NODE_VERSION_UNSUPPORTED.*Node >=22\.13/i)
    },
  )

  it('keeps the declared repository runtime aligned with the SQLite adapter floor', () => {
    const packageEngine = readJson('package.json').engines.node
    const lockEngine = readJson('package-lock.json').packages[''].engines.node
    const nvmVersion = readFileSync(new URL('../../../.nvmrc', import.meta.url), 'utf8').trim()

    expect(SUPPORTED_NODE_ENGINE).toBe('>=22.13 <23 || >=23.4')
    expect(packageEngine).toBe(SUPPORTED_NODE_ENGINE)
    expect(lockEngine).toBe(packageEngine)
    expect(nvmVersion).toBe('22.13')
    expect(() => assertSqliteRuntime('22.13.0')).not.toThrow()
    expect(() => assertSqliteRuntime('22.12.999')).toThrow(/DURABLE_MUTEX_NODE_VERSION_UNSUPPORTED/)
  })
})
