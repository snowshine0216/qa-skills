import { describe, expect, it } from 'vitest'
import { selectInventoryLaneAccounts } from '../../lib/browser-session/inventoryLaneSelection.mjs'

const user = (name, capabilities) => ({
  name, username: name, object_type: 'user', object_id: `${name}-id`, capabilities,
  feature_tags: ['BCIN-8194'], plan_fixture: name,
})

describe('inventory lane selection', () => {
  it('selects distinct compatible login users up to runnable units and five-lane ceiling', () => {
    const result = selectInventoryLaneAccounts({
      users: [
        user('admin-1', ['login', 'subscription-full-privilege']),
        user('admin-2', ['login', 'subscription-full-privilege']),
        user('no-login', ['subscription-full-privilege']),
      ],
      runnableUnits: [{ id: 'u1', requiredCapabilities: ['subscription-full-privilege'] }, { id: 'u2', requiredCapabilities: [] }],
    })
    expect(result.mode).toBe('parallel')
    expect(result.effective_lane_count).toBe(2)
    expect(result.assignments.map((row) => row.username)).toEqual(['admin-1', 'admin-2'])
    expect(new Set(result.assignments.map((row) => row.username)).size).toBe(2)
  })

  it('returns an attributed serial fallback when fewer than two users are compatible', () => {
    const result = selectInventoryLaneAccounts({
      users: [user('admin-1', ['login'])], runnableUnits: [{ id: 'u1' }, { id: 'u2' }],
    })
    expect(result).toMatchObject({ mode: 'serial-fallback', effective_lane_count: 1 })
    expect(result.fallback_reason).toMatch(/distinct/i)
  })

  it('keeps inventory credentials out of the lane-selection result', () => {
    const users = [
      { ...user('admin-1', ['login']), password: 'inventory-secret-1' },
      { ...user('admin-2', ['login']), password: 'inventory-secret-2' },
    ]
    const result = selectInventoryLaneAccounts({ users, runnableUnits: [{ id: 'u1' }, { id: 'u2' }] })
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('inventory-secret')
    expect(serialized).not.toContain('password')
  })

  it('reserves the authenticated account on an active sparse lane', () => {
    const result = selectInventoryLaneAccounts({
      users: [
        user('admin-1', ['login', 'replacement-only']),
        user('admin-2', ['login', 'active-only', 'replacement-only']),
      ],
      runnableUnits: [
        { id: 'replacement', requiredCapabilities: ['replacement-only'] },
        { id: 'active', requiredCapabilities: ['active-only'] },
      ],
      reservations: [{ lane: 2, unit_id: 'active', username: 'admin-2' }],
      maxLanes: 2,
    })

    expect(result).toMatchObject({ mode: 'parallel', effective_lane_count: 2 })
    expect(result.assignments).toEqual([
      expect.objectContaining({ lane: 1, unit_id: 'replacement', username: 'admin-1' }),
      expect.objectContaining({ lane: 2, unit_id: 'active', username: 'admin-2' }),
    ])
  })

  it('fails closed when only the active account can satisfy a replacement', () => {
    const result = selectInventoryLaneAccounts({
      users: [user('admin-2', ['login', 'active-only', 'replacement-only'])],
      runnableUnits: [
        { id: 'replacement', requiredCapabilities: ['replacement-only'] },
        { id: 'active', requiredCapabilities: ['active-only'] },
      ],
      reservations: [{ lane: 2, unit_id: 'active', username: 'admin-2' }],
      maxLanes: 2,
    })

    expect(result).toMatchObject({ mode: 'serial-fallback', effective_lane_count: 1 })
    expect(result.assignments).toEqual([
      expect.objectContaining({ lane: 2, unit_id: 'active', username: 'admin-2' }),
    ])
  })

  it('rejects duplicate reservations in the inventory path', () => {
    expect(() => selectInventoryLaneAccounts({
      users: [user('admin-1', ['login']), user('admin-2', ['login'])],
      runnableUnits: [{ id: 'u1' }, { id: 'u2' }],
      reservations: [
        { lane: 1, unit_id: 'u1', username: 'admin-1' },
        { lane: 2, unit_id: 'u2', username: ' ADMIN-1 ' },
      ],
      maxLanes: 2,
    })).toThrow(/reservation/i)
  })
})
