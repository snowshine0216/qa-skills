import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { immutable, json, locked } from './storage.mjs'
const factValue = ({ identity, revision, revisionKind, hash, payload }) => ({ identity, revision, revisionKind, hash, payload })
export async function retainFacts(root, observations) {
  const registry = join(root, '../../facts')
  return locked(registry, () => {
    for (const item of observations) {
      const path = join(registry, `${digestValue([item.identity, item.revision])}.json`)
      if (!existsSync(path)) continue
      const stored = json(path)
      if (digestValue(stored.payload) !== stored.hash || stored.identity !== item.identity || stored.revision !== item.revision) throw new Error('INTEGRITY_FAILURE')
      if (digestValue(stored) !== digestValue(factValue(item))) throw Object.assign(new Error('SOURCE_CONFLICT'),
        { identity: item.identity, key: item.payload.key })
    }
    for (const item of observations) immutable(join(registry, `${digestValue([item.identity, item.revision])}.json`), factValue(item))
  })
}
