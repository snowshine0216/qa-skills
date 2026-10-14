import { expect, test } from 'vitest'
import { runResourcesCli } from '../../../lib/domains/resources/cli.mjs'

const sentinel = 'SYNTHETIC-CREDENTIAL-SENTINEL'
test.each(['arbitrary dependency ', 'Authorization: Bearer ', 'INVALID_', 'STALE_', 'MISSING_DEPENDENCY '])(
  'resource CLI contains factory/read errors %s', async prefix => {
    const error = Object.assign(new Error(prefix + sentinel), { stack: sentinel, path: sentinel, headers: { token: sentinel } })
    for (const storeFactory of [() => { throw error }, () => ({ read: async () => { throw error } })]) {
      const response = await runResourcesCli(['read', '--input', '/unused'], {
        readInput: () => JSON.stringify({ permitted: true, id: 'work-case' }), storeFactory })
      expect(response).toEqual({ apiVersion: 'q4-workflow/v1', exitCode: 3,
        error: 'EXECUTION_OR_STORE_FAILURE', save: { status: 'not-saved' } })
      expect(JSON.stringify(response)).not.toContain(sentinel)
    }
  })

test.each([['INVALID_CONTRACT', 1], ['MISSING_DEPENDENCY', 2], ['UNSAFE_ID', 3], ['RECORD_NOT_FOUND', 3],
  ['STALE_REVISION', 3], ['STORE_BUSY', 3], ['READBACK_FAILURE', 3]])(
  'resource CLI preserves %s and exit %s', async (code, exitCode) => {
    const response = await runResourcesCli(['read', '--input', '/unused'], {
      readInput: () => JSON.stringify({ permitted: true, id: 'work-case' }),
      storeFactory: () => { throw Object.assign(new Error(code), { stack: sentinel }) } })
    expect(response).toEqual({ apiVersion: 'q4-workflow/v1', exitCode, error: code, save: { status: 'not-saved' } })
    expect(JSON.stringify(response)).not.toContain(sentinel)
  })
