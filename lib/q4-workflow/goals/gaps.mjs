import { AUTHORITY_VERSIONS } from './catalog.mjs'
export function goalGaps(snapshot, goal, result, identities) {
  const gaps = []
  if (goal.units.some(unit => unit.membership.state === 'unknown' || unit.applicability.state === 'unknown')) gaps.push('unknown-unit-membership-or-applicability')
  if (snapshot.sources.some(source => typeof source.asOf !== 'string' || typeof source.version !== 'string' || typeof source.sha256 !== 'string')) gaps.push('source-version-or-asof-unknown')
  if (snapshot.sources.some(source => !source.evidence.some(ref => ref.sha256 === source.sha256))) gaps.push('source-digest-not-bound-to-evidence')
  for (const resource of identities.resources.filter(item => item.state === 'conflicting')) {
    if (resource.links.some(link => link.goalId === goal.id)) gaps.push(`shared-resource-conflict:${resource.identity}`)
  }
  if (goal.population.completeness !== 'complete' || goal.population.unknownMembership.length || goal.population.omissions.length) gaps.push('incomplete-population')
  if (goal.population.review.state !== 'accepted') gaps.push('population-review-pending')
  if (goal.conflicts.length) gaps.push('source-conflict')
  if (snapshot.sources.some(source => source.status !== 'complete' || source.coverage.state !== 'complete' || source.coverage.omissions.length)) gaps.push('incomplete-source-coverage')
  if (snapshot.authorities.some(ref => AUTHORITY_VERSIONS.find(item => item.url === ref.url).sha256 !== ref.sha256 || ref.hashNormalization !== 'utf8-trim')) gaps.push('authority-version-conflict')
  if (!result.integrity.valid || !result.integrity.reviewable) gaps.push('evidence-not-currently-verified')
  for (const protocol of goal.protocols) {
    if (protocol.state !== 'reviewed' || protocol.obligations.some(item => item.state !== 'reviewed')) gaps.push(`protocol-incomplete:${protocol.id}`)
    for (const finding of protocol.findings.filter(item => item.state !== 'resolved')) gaps.push(`${finding.kind}:${finding.state}:${finding.id}`)
  }
  return [...new Set(gaps)]
}
