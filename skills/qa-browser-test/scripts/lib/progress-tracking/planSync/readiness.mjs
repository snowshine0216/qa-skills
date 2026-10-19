import { isSubObjectV1 } from '../../test-plan/subObjectV1.mjs'
import { qualifiedObjectKey } from '../../object-provisioning/objectsRepository.mjs'
import { isObjectEntryReady } from '../../coverage-contract/unitScheduling.mjs'
import { componentReady } from '../../object-provisioning/componentReadiness.mjs'
import { reject } from './diagnostics.mjs'

function fixtureEntries(manifest) {
  const collections = isSubObjectV1(manifest) ? ['objects'] : ['standalone_files', 'strategy_objects']
  return collections.flatMap((collection) => (manifest?.[collection] ?? [])
    .map((entry) => ({ key: qualifiedObjectKey(collection, entry), entry })))
}

function componentClaims(entry) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  return components.filter((component) => componentReady(entry, component?.component_id))
    .map((component) => JSON.stringify([component.component_id, (component.verification ?? component).verified_field]))
}

function hasNewReadyComponent(original, entry) {
  const previous = new Set(componentClaims(original))
  return componentClaims(entry).some((claim) => !previous.has(claim))
}

function hasNewReadyClaim(original, entry) {
  return (entry.created && !original?.created)
    || (entry.status === 'created' && original?.status !== 'created')
    || (isObjectEntryReady(entry) && !isObjectEntryReady(original))
    || hasNewReadyComponent(original, entry)
}

// A preparation-only adoption may retain readiness, never create it. Match
// schema-qualified identities so another collection or matrix name cannot lend it.
export function assertNoReadyFixtures(previous, next) {
  const originals = fixtureEntries(previous)
  for (const { key, entry } of fixtureEntries(next)) {
    const matches = originals.filter((original) => original.key === key)
    const original = matches.length === 1 ? matches[0].entry : undefined
    if (hasNewReadyClaim(original, entry)) reject('SYNC_FIXTURE_READINESS_FORBIDDEN')
  }
}
