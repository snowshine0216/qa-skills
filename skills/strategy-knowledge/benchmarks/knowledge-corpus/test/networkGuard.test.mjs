import { describe, expect, it } from 'vitest'
import { createNetworkGuard } from '../lib/networkGuard.mjs'

describe('createNetworkGuard', () => {
  it('blocks fetch and records the attempted target', async () => {
    const guard = createNetworkGuard()
    await expect(guard.run(() => fetch('https://example.com'))).rejects.toThrow('offline network denied')
    expect(guard.attempts()).toEqual(['fetch:https://example.com/'])
  })
})
