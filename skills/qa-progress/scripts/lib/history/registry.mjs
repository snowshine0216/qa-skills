import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { immutable, json, locked } from './storage.mjs'
import { factKey, factRevision } from './facts.mjs'
const factValue = ({ identity, revision, revisionKind, hash, payload }) => ({ identity, revision, revisionKind, hash, payload })
const comparable = fact => ({ ...factValue(fact), revision: factRevision(fact) })
function assertCompatible(stored, item) {
  if (stored && digestValue(comparable(stored)) !== digestValue(comparable(item))) {
    throw Object.assign(new Error('SOURCE_CONFLICT'), { identity: item.identity, key: item.payload.key })
  }
}
function acceptedFacts(registry, observations) {
  const keys = new Set(observations.map(factKey)), accepted = new Map()
  for (const name of readdirSync(registry).filter(name => name.endsWith('.json'))) {
    const fact = json(join(registry, name)), key = factKey(fact)
    if (digestValue(fact.payload) !== fact.hash || name !== `${digestValue([fact.identity, fact.revision])}.json`) throw new Error('INTEGRITY_FAILURE')
    if (!keys.has(key)) continue
    assertCompatible(accepted.get(key), fact)
    accepted.set(key, fact)
  }
  return accepted
}
export async function retainFacts(root, observations) {
  const registry = join(root, '../../facts')
  return locked(registry, () => {
    const accepted = acceptedFacts(registry, observations)
    const pending = new Map()
    for (const item of observations) {
      const key = factKey(item)
      assertCompatible(pending.get(key) ?? accepted.get(key), item)
      if (!accepted.has(key)) pending.set(key, factValue(item))
    }
    for (const [key, fact] of pending) immutable(join(registry, `${key}.json`), fact)
  })
}
