import { AUTHORITY_VERSIONS } from './catalog.mjs'
const when = (condition, gap) => condition ? [gap] : []

export function goalGaps(snapshot, goal, result, identities) {
  const gaps = [
    ...when(goal.units.some(unit => unit.membership.state === 'unknown' || unit.applicability.state === 'unknown'),
      'unknown-unit-membership-or-applicability'),
    ...when(snapshot.sources.some(source => typeof source.asOf !== 'string' || typeof source.version !== 'string' ||
      typeof source.sha256 !== 'string'), 'source-version-or-asof-unknown'),
    ...when(snapshot.sources.some(source => !source.evidence.some(ref => ref.sha256 === source.sha256)),
      'source-digest-not-bound-to-evidence'),
    ...identities.resources.filter(item => item.state === 'conflicting' && item.links.some(link => link.goalId === goal.id))
      .map(resource => `shared-resource-conflict:${resource.identity}`),
    ...when(goal.population.completeness !== 'complete' || goal.population.unknownMembership.length ||
      goal.population.omissions.length, 'incomplete-population'),
    ...when(goal.population.review.state !== 'accepted', 'population-review-pending'),
    ...when(goal.conflicts.length, 'source-conflict'),
    ...when(snapshot.sources.some(source => source.status !== 'complete' || source.coverage.state !== 'complete' ||
      source.coverage.omissions.length), 'incomplete-source-coverage'),
    ...when(snapshot.authorities.some(ref => AUTHORITY_VERSIONS.find(item => item.url === ref.url).sha256 !== ref.sha256 ||
      ref.hashNormalization !== 'utf8-trim'), 'authority-version-conflict'),
    ...when(!result.integrity.valid || !result.integrity.reviewable, 'evidence-not-currently-verified'),
    ...goal.protocols.flatMap(protocol => [
      ...when(protocol.state !== 'reviewed' || protocol.obligations.some(item => item.state !== 'reviewed'),
        `protocol-incomplete:${protocol.id}`),
      ...protocol.findings.filter(item => item.state !== 'resolved').map(finding => `${finding.kind}:${finding.state}:${finding.id}`),
    ]),
  ]
  return [...new Set(gaps)]
}
