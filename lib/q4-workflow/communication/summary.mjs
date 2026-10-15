import { actualInstant, meaningful } from '../review/contract.mjs'
import { validateSource } from '../progress/source.mjs'
import { inspectEvidence } from '../review/integrity.mjs'
import { readConcern } from './concern.mjs'
import { reviewFailure } from '../review/failure.mjs'

export async function summarizeConcernScope(request, dependencies = {}) {
  try {
    const { source, ...facts } = request
    validateSource(facts, source)
    if (!meaningful(facts.scope) || !actualInstant(facts.asOf) || !Array.isArray(facts.concernIds) ||
      new Set(facts.concernIds).size !== facts.concernIds.length || !Array.isArray(facts.gaps)) throw new Error('INVALID_SCOPE')
    const integrity = await inspectEvidence({ evidence: source.evidence }, dependencies.evidenceReader)
    const concerns = await Promise.all(facts.concernIds.map(id => readConcern(id, { ...dependencies, cutoff: facts.asOf })))
    const gaps = [...facts.gaps, ...concerns.flatMap(item => item.snapshot?.facts.gaps ?? []),
      ...concerns.filter(item => item.exitCode || item.closureGap).map(item => item.error ?? item.closureGap)]
    const known = integrity.valid && source.status === 'complete' && source.authority === 'checked-concern-scope' &&
      source.asOf === facts.asOf && facts.membershipComplete === true && concerns.every(item => !item.exitCode && item.integrity.valid)
    const open = concerns.some(item => ['active', 'awaiting-input'].includes(item.concernState))
    return { apiVersion: 'q4-workflow/v1', exitCode: 0, state: !known ? 'unknown' : open ? 'open-concerns' : 'no-qualifying-risk',
      scope: facts.scope, asOf: facts.asOf, gaps, concerns,
      text: !known ? 'Risk scope remains unknown; checked-source coverage incomplete' :
        open ? 'Open concerns in '+facts.scope+' as of '+facts.asOf : 'No qualifying open concerns in '+facts.scope+' as of '+facts.asOf }
  } catch (error) { return reviewFailure(error) }
}
