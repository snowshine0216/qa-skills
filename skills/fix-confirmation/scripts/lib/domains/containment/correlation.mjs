import topology from '../../../../../fix-tracker/config/topology.json' with { type: 'json' }
import { routeFor, compileRouteCatalog } from '../../../../../fix-tracker/scripts/lib/routing/routeCatalog.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

const equal = (left, right) => left != null && right != null && digestValue(left) === digestValue(right)
const repository = root => root?.owner && root?.repo ? root.owner + '/' + root.repo : null

function ancestry(evidence, repo, ancestor, descendant) {
  return Boolean(ancestor && descendant && evidence?.contains === true && evidence.repository === repo &&
    evidence.ancestor === ancestor && evidence.descendant === descendant)
}

function correlated(match, target, source) {
  const evidence = match.evidence, kind = target.containment.kind
  if (!evidence || evidence.kind !== kind || !source?.commit) return false
  if (kind === 'source-ancestry') return ancestry(evidence, target.repository, source.commit, match.checkoutSha)
  if (kind === 'artifact-manifest-chain') return source.containingWarEvidence?.some(item =>
    item.war_version === match.version && equal(item, evidence)) === true
  if (!equal(match.embedded_artifact, evidence.artifact)) return false
  if (kind === 'embedded-artifact-reference') return source.containingWarEvidence?.some(item =>
    item.war_version === match.embedded_artifact.version && equal(item, evidence.verified_upstream_war)) === true
  return kind === 'embedded-artifact-ancestry' &&
    ancestry(evidence, source.repository, source.commit, match.embedded_artifact.commit_hash)
}

function targetValid(target, expected, source) {
  if (!target || !Array.isArray(target.matches)) return false
  const definition = Object.fromEntries(Object.keys(expected).map(key => [key, target[key]]))
  return equal(definition, expected) && target.matches.every(match => match && typeof match === 'object' && correlated(match, expected, source))
}

function sourceRepository(route, root) {
  return route.propagation.kind === 'package-manifest' ? route.propagation.downstream_repository : repository(root)
}

export function hasOwningCorrelation(fix, catalog = topology) {
  const root = fix?.rootPr
  if (!root || !Number.isSafeInteger(root.number) || root.number <= 0) return false
  if (!Array.isArray(fix.hops) || !fix.hops.length || fix.hops.some(hop => !hop || typeof hop.merged !== 'boolean') ||
    fix.hops[0].repo !== repository(root) || fix.hops[0].downstream_change?.ref !== root.number) return false
  const routes = compileRouteCatalog(catalog), rootRepository = repository(root)
  if (!Object.hasOwn(routes, rootRepository) || !Object.hasOwn(routes[rootRepository], fix.release_line)) return false
  const route = routeFor(catalog, rootRepository, fix.release_line)
  const targets = fix.terminal?.targets
  if (!route || !equal(route, fix.route) || !Array.isArray(targets) || targets.some(target => !target) ||
    targets.length !== route.terminal.targets.length) return false
  const source = fix.propagation?.terminal_source
  if (source && source.repository !== sourceRepository(route, root)) return false
  if (new Set(targets.map(target => target.id)).size !== targets.length) return false
  return route.terminal.targets.every(expected => targetValid(targets.find(target => target.id === expected.id),
    expected, source))
}
