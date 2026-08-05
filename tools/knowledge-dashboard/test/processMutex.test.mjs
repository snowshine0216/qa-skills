import { describe, expect, it } from 'vitest'
import { assertSqliteRuntime } from '../lib/processMutex.mjs'

describe('process mutex runtime contract', () => {
  it.each(['22.13.0', '22.22.2', '23.4.0', '24.0.0'])(
    'accepts a Node runtime where node:sqlite is available without a flag: %s', version => {
      expect(() => assertSqliteRuntime(version)).not.toThrow()
    },
  )

  it.each(['22.0.0', '22.12.0', '23.3.0'])(
    'fails clearly before loading node:sqlite on an unsupported runtime: %s', version => {
      expect(() => assertSqliteRuntime(version)).toThrow(/DURABLE_MUTEX_NODE_VERSION_UNSUPPORTED.*Node >=22\.13/i)
    },
  )
})
