import { expect, test } from 'vitest'
import { importResources } from '../../resources/workflow.mjs'
import { request } from './fixtures.mjs'

const sentinel = 'SYNTHETIC-CREDENTIAL-SENTINEL'
test.each(['Authorization: Bearer ', 'arbitrary dependency ', 'INVALID_', 'STALE_REVISION '])(
  'import failure contains dependency prose %s', async prefix => {
    const error = Object.assign(new Error(prefix + sentinel), { stack: sentinel, path: sentinel, headers: { token: sentinel } })
    for (const operation of ['read', 'append']) {
      const store = { read: async () => null, append: async () => null,
        [operation]: async () => { throw error } }
      const response = await importResources(request(), { store })
      expect(response).toEqual({ apiVersion: 'q4-workflow/v1', exitCode: 3,
        error: 'EXECUTION_OR_STORE_FAILURE', save: { status: 'not-saved' } })
      expect(JSON.stringify(response)).not.toContain(sentinel)
    }
  })

test.each([['INVALID_RESOURCES', 1], ['INVALID_CONTRACT', 1], ['UNSUPPORTED_SCHEMA', 1], ['UNSAFE_CONTENT', 1],
  ['STALE_REVISION', 3], ['SOURCE_CONFLICT', 3], ['RESOURCE_SOURCE_CONFLICT', 3], ['STORE_BUSY', 3], ['READBACK_FAILURE', 3]])(
  'resource store declared %s retains original exit %s', async (code, exitCode) => {
    const store = { read: async () => { throw new Error(code) } }
    expect(await importResources(request(), { store })).toEqual({ apiVersion: 'q4-workflow/v1',
      exitCode, error: code, save: { status: 'not-saved' } })
  })
