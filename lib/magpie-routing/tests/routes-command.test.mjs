import { describe, expect, it, vi } from 'vitest'

import { runRoutes } from '../cli/commands/routes.mjs'

const catalog = (...ids) => async () => ({ ok: true, json: async () => ({ data: ids.map((id) => ({ id })) }) })

describe('cc-magpie routes', () => {
  it('prints the rendered table using the live catalog', async () => {
    const writeImpl = vi.fn()
    const result = await runRoutes({ args: [], fetchImpl: catalog('group/qa-sonnet-high'), writeImpl })
    expect(result).toEqual({ status: 0, signal: null })
    const text = writeImpl.mock.calls.map(([chunk]) => chunk).join('')
    expect(text).toContain('Route rules')
    expect(text).toMatch(/main\s+main session\s+group\/qa-sonnet-high\s+live/)
    expect(text).toMatch(/automation-review-judge\s+group\/qa-judge\s+missing/)
  })

  it('prints the same data as JSON with --json', async () => {
    const writeImpl = vi.fn()
    await runRoutes({ args: ['--json'], fetchImpl: catalog('group/qa-judge'), writeImpl })
    const data = JSON.parse(writeImpl.mock.calls.map(([chunk]) => chunk).join(''))
    expect(Object.keys(data)).toEqual(['rules', 'matrix', 'groups'])
    expect(data.rules.find(({ name }) => name === 'automation-review-judge')).toMatchObject({ live: true })
  })

  it('still prints the rules, all missing, when the gateway is down', async () => {
    const writeImpl = vi.fn()
    const errImpl = vi.fn()
    const fetchImpl = async () => {
      throw Object.assign(new Error('refused'), { cause: { code: 'ECONNREFUSED' } })
    }
    await runRoutes({ args: [], fetchImpl, writeImpl, writeErrImpl: errImpl })
    expect(errImpl).toHaveBeenCalledWith('cc-magpie: pilot gateway not reachable; every group shows as missing\n')
    expect(writeImpl.mock.calls.map(([chunk]) => chunk).join('')).not.toMatch(/\blive\b/)
  })

  it('rejects other arguments', async () => {
    await expect(runRoutes({ args: ['--yaml'], fetchImpl: vi.fn(), writeImpl: vi.fn() })).rejects.toThrow(
      'Usage: cc-magpie routes [--json]',
    )
  })
})
