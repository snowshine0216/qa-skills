import { validateReceipt } from '../confirmation/contract.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

export const actualInstant = value => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))

export function retainedReceipt(snapshot) {
  const receipt = validateReceipt(snapshot.receipt)
  const required = ['resource', 'principal', 'permittedScope', 'version', 'asOf', 'extractedAt', 'presence', 'omissions']
  if (required.some(key => !Object.hasOwn(receipt, key)) || !actualInstant(receipt.extractedAt) ||
    !Array.isArray(receipt.omissions)) throw new Error('INVALID_SOURCE_RECEIPT')
  if (receipt.status === 'not-applicable' && (!receipt.applicability?.source || !receipt.applicability?.reason)) throw new Error('INVALID_SOURCE_RECEIPT')
  if (receipt.status === 'complete' && !['successful-with-results', 'successfully-empty'].includes(receipt.presence)) throw new Error('INVALID_SOURCE_RECEIPT')
  if ((receipt.presence === 'successfully-empty' || !['complete', 'partial'].includes(receipt.status)) && snapshot.facts.length) throw new Error('INVALID_SOURCE_RECEIPT')
  if (snapshot.facts.some(fact => fact.temporal === 'historical' && !actualInstant(fact.eventAt))) throw new Error('INVALID_SOURCE_RECEIPT')
  return { ...receipt, retained: snapshot.facts.length ? { kind: 'sanitized-facts', sha256: digestValue(snapshot.facts) } :
    { state: 'absent', reason: 'No retained facts' } }
}
