import { expect, it } from 'vitest'
import { loadStage2V7Authority, loadStage2V8Authority } from '../../../lib/stageTrust/amendment/loader.mjs'

it('consults isolated v6 authority before rejecting only a missing v7 package', async () => {
  const calls = []
  const paths = { root: '/canonical', amendmentV6: '/canonical/v6', amendmentV7: '/canonical/v7' }
  const prior = {
    authority: {
      amendment: { version: 'stage-2-trust-amendment/v6', successorCommit: 'd'.repeat(40), successorTree: 'e'.repeat(40) },
    },
    protectedPaths: ['changed.mjs'],
  }
  const fs = {
    assertSafePath: async () => {},
    directoryMetadata: async () => ({}),
    readBound: async () => 'v6-seal',
    listFiles: async () => { calls.push('v7'); throw new Error('AMENDMENT_V7_INVALID') },
  }
  await expect(loadStage2V7Authority({ fs, paths, currentHead: '7'.repeat(40), transitionDeps: {} }, {
    loadPrior: async () => { calls.push('v6'); return prior },
  })).rejects.toThrow('AMENDMENT_V7_INVALID')
  expect(calls).toEqual(['v6', 'v7'])
})

it('consults isolated v7 authority before rejecting only a missing v8 package', async () => {
  const calls = []
  const paths = { root: '/canonical', amendmentV7: '/canonical/v7', amendmentV8: '/canonical/v8' }
  const prior = {
    authority: {
      amendment: { version: 'stage-2-trust-amendment/v7', successorCommit: 'd'.repeat(40), successorTree: 'e'.repeat(40) },
    },
    protectedPaths: ['changed.mjs'],
  }
  const fs = {
    assertSafePath: async () => {},
    directoryMetadata: async () => ({}),
    readBound: async () => 'v7-seal',
    listFiles: async () => { calls.push('v8'); throw new Error('AMENDMENT_V8_INVALID') },
  }
  await expect(loadStage2V8Authority({ fs, paths, currentHead: '7'.repeat(40), transitionDeps: {} }, {
    loadPrior: async () => { calls.push('v7'); return prior },
  })).rejects.toThrow('AMENDMENT_V8_INVALID')
  expect(calls).toEqual(['v7', 'v8'])
})
