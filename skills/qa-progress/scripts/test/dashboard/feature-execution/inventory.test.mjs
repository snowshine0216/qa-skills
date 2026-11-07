import { afterEach, expect, it } from 'vitest'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { assertCapturedInventory, consumedInventory } from '../../../lib/dashboard/feature-execution/inventory.mjs'
import { featureDefinition, legacyFeatureDefinition } from '../../../lib/dashboard/feature-execution/definition.mjs'
import { nativeFixture } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).forEach(close => close()))
const directory = name => ({ name, type: 'directory' })
const rootListing = names => [{ path: '', kind: 'listing', names: names.map(directory) }]
const consumedRoot = (entries, definition) => consumedInventory(entries, definition)[0].names.map(member => member.name)

it('consumes per-platform feature folders under the current definition and rejects malformed ones', () => {
  const entries = rootListing(['BCIN-1140', 'BCIN-1140-2', 'BCIN-1140-Web', 'BCIN-1140-web', 'notes'])
  expect(consumedRoot(entries)).toEqual(['BCIN-1140', 'BCIN-1140-web'])
  expect(consumedRoot(entries, featureDefinition)).toEqual(['BCIN-1140', 'BCIN-1140-web'])
})

it('replays a capture sealed under the legacy definition with the folder pattern it was taken with', () => {
  const entries = rootListing(['BCIN-1140', 'BCIN-1140-web'])
  expect(consumedRoot(entries, legacyFeatureDefinition)).toEqual(['BCIN-1140'])
  const fixture = nativeFixture(); cleanup.push(fixture.dispose)
  for (const name of ['BCIN-1140', 'BCIN-1140-web']) mkdirSync(join(fixture.plansRoot, name))
  const sealed = [...entries, { path: 'BCIN-1140/runs', kind: 'absent' }]
  expect(() => assertCapturedInventory(fixture.plansRoot, sealed, legacyFeatureDefinition)).not.toThrow()
})

it('refuses a definition it does not know', () => {
  expect(() => consumedInventory(rootListing(['BCIN-1140']), { ...featureDefinition, featurePattern: '.*' })).toThrow('FEATURE_DEFINITION_UNKNOWN')
})
