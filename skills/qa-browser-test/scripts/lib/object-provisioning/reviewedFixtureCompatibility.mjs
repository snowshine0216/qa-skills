import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { resolveCloneRoutes } from './cloneRecipe.mjs'
import { permittedGeneratedIdentity, replayFixtureOutcome } from './reviewedFixtureOutcomes.mjs'
import { replayFixtureScope } from './reviewedFixtureScope.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'

const collections = (aggregate) => aggregate.schema_version === 'sub-object-v1' ? ['objects'] : ['strategy_objects', 'standalone_files']
const equal = (a, b) => canonicalLeanJson(a) === canonicalLeanJson(b)
const fail = () => { throw checkpointError('CHECKPOINT_REVIEW_REQUIRED') }

function entriesMatch(baseline, live) {
  for (const key of collections(baseline)) {
    const before = baseline[key] ?? [], after = live[key] ?? []
    if (before.length !== after.length) fail()
    const names = before.map((e) => e.id ?? `${e.object_type}:${e.name}`)
    if (new Set(names).size !== names.length) fail()
    if (before.some((entry, i) => entry.object_id != null && entry.object_id !== after[i].object_id)) fail()
    if (before.some((entry, i) => entry.id !== after[i].id || entry.name !== after[i].name || entry.object_type !== after[i].object_type)) fail()
  }
}

function withIdentities(baseline, live) {
  return { ...baseline, ...Object.fromEntries(collections(baseline).filter((key) => baseline[key]).map((key) => [key,
    baseline[key].map((entry, i) => ({ ...entry, ...permittedGeneratedIdentity(entry, live[key][i]) })),
  ])) }
}

function clonePreparation(aggregate, live, baseline) {
  if (baseline.schema_version === 'sub-object-v1') return aggregate
  const decisions = { decisions: (baseline.strategy_objects ?? []).filter((e) => e.source === 'clone').map((e) => ({
    alias: e.name, decision: e.clone_route === 'independent' ? 'create_new' : 'clone_from_inventory',
  })) }
  const routed = resolveCloneRoutes({ aggregate, decisions }).aggregate
  return { ...aggregate, ...Object.fromEntries(collections(aggregate).filter((key) => aggregate[key]).map((key) => [key,
    aggregate[key].map((entry, i) => live[key][i].clone_route === undefined ? entry : routed[key][i]),
  ])) }
}

export function assertReviewedFixtureCompatibility({ reviewedBaseline, liveObjects, lifecycleContext = {} }) {
  if (equal(reviewedBaseline, liveObjects)) return
  if (!reviewedBaseline || !liveObjects) fail()
  entriesMatch(reviewedBaseline, liveObjects)
  const scoped = replayFixtureScope(reviewedBaseline, liveObjects, lifecycleContext)
  let candidate = clonePreparation(withIdentities(scoped, liveObjects), liveObjects, reviewedBaseline)
  for (const key of collections(scoped)) {
    for (const [i, entry] of (scoped[key] ?? []).entries()) {
      candidate = replayFixtureOutcome(candidate, entry, liveObjects[key][i], key === 'standalone_files')
    }
  }
  if (!equal(candidate, liveObjects)) fail()
}
