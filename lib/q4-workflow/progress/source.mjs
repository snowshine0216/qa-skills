import { actualInstant, meaningful } from '../review/contract.mjs'
import { digestValue, digestBytes, canonicalJson } from '../evidence/codec.mjs'
import { assertJsonValue } from '../evidence/values.mjs'
import { assertSafeContent } from '../evidence/safety.mjs'
export function validateSource(facts, source) {
  assertJsonValue({ facts, source })
  assertSafeContent({ facts, source })
  if (source?.permitted !== true || ![source.sourceId, source.authority, source.resource].every(meaningful) || !actualInstant(source.asOf) ||
    !['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable', 'unknown'].includes(source.status) ||
    digestValue(facts) !== digestValue(source.facts)) throw new Error('INVALID_SOURCE')
  const binding = { sourceId: source.sourceId, resource: source.resource, authority: source.authority, asOf: source.asOf, facts }
  const content = canonicalJson(binding)
  if (!source.evidence?.some(ref => ref.sanitized === true && ref.content === content &&
    ref.sha256 === digestBytes(content))) throw new Error('INVALID_SOURCE_BINDING')
}
