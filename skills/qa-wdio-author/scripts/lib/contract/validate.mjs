import { CONTRACT_SCHEMA_VERSION } from './schema.mjs'

const ALLOWED_KEYS = Object.freeze(['version'])

export function validateContractEnvelope(envelope) {
  if (envelope == null || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new Error('contract envelope must be an object')
  }
  const extra = Object.keys(envelope).filter((key) => !ALLOWED_KEYS.includes(key))
  if (extra.length > 0) throw new Error(`unknown contract keys: ${extra.join(', ')}`)
  if (envelope.version !== CONTRACT_SCHEMA_VERSION) {
    throw new Error(`contract version must be ${CONTRACT_SCHEMA_VERSION}`)
  }
  return { version: envelope.version }
}
