import { expect, it } from 'vitest'
import { createFrozenJenkins } from './frozenJenkins.mjs'

it('reuses the initial build rows for the same fully configured Jenkins query', async () => {
  let rows = [{ number: 1, version: 'first' }]
  const calls = []
  const frozen = createFrozenJenkins({
    listBuildRows: async (...args) => { calls.push(args); return rows },
  })
  const args = ['job', undefined, undefined, 'web-dossier', 'mstr_internal']
  await expect(frozen.listBuildRows(...args)).resolves.toEqual([{ number: 1, version: 'first' }])
  rows = [{ number: 2, version: 'later' }]
  await expect(frozen.listBuildRows(...args)).resolves.toEqual([{ number: 1, version: 'first' }])
  expect(calls).toEqual([args])
})
