import { describe, it, expect } from 'vitest'
import { InventoryStoreError, inventoryError } from '../lib/inventoryErrors.mjs'

describe('InventoryStoreError', () => {
  it('carries the code, name and prefixed message', () => {
    const error = inventoryError('INVENTORY_SHARD_INVALID', 'bad shard', { category: 'report' })
    expect(error).toBeInstanceOf(InventoryStoreError)
    expect(error.code).toBe('INVENTORY_SHARD_INVALID')
    expect(error.name).toBe('InventoryStoreError')
    expect(error.message).toBe('INVENTORY_SHARD_INVALID: bad shard')
    expect(error.category).toBe('report')
  })

  // Context is caller-supplied and may legitimately describe another error (e.g. a
  // rollbackCause carrying its own `code`). Spreading it must never rewrite this error's
  // identity, or `err.code === 'X'` dispatch downstream silently takes the wrong branch.
  it('never lets context clobber code, name or message', () => {
    const error = inventoryError('INVENTORY_RECOVERY_FAILED', 'real message', {
      code: 'ATTACKER_CODE', name: 'AttackerName', message: 'attacker message',
    })
    expect(error.code).toBe('INVENTORY_RECOVERY_FAILED')
    expect(error.name).toBe('InventoryStoreError')
    expect(error.message).toBe('INVENTORY_RECOVERY_FAILED: real message')
  })
})
