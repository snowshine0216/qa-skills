import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { featureFolderPattern } from '../../../../../../lib/qa-plans/featureFolder.mjs'
// What a Feature capture reads. `featurePattern` names the feature folders it takes from the
// qa-plans root; a capture seals the definition it was taken under, and replay re-verifies its
// inventory with that same pattern, so a capture taken before per-platform folders (`BCIN-1140-web`)
// still replays exactly.
const base = { reader: 'qa-plans-runs/v1', selector: 'FEATURE/runs/RUN/test-results.md',
  timeRule: 'original Run start after revision and explicit lineage reconciliation', actualScope: 'configured native tree; no date prefilter' }
export const legacyFeatureDefinition = { ...base, featurePattern: '^[A-Z][A-Z0-9_]*-\\d+$' }
export const featureDefinition = { ...base, featurePattern: featureFolderPattern() }
const known = [featureDefinition, legacyFeatureDefinition]
export const knownFeatureDefinition = definition => known.some(item => canonicalJson(item) === canonicalJson(definition))
// A predicate over feature folder names for a known definition; an unknown definition is refused.
export function featureFolderMatcher(definition = featureDefinition) {
  if (!knownFeatureDefinition(definition)) throw new Error('FEATURE_DEFINITION_UNKNOWN')
  const pattern = new RegExp(definition.featurePattern)
  return name => pattern.test(name)
}
