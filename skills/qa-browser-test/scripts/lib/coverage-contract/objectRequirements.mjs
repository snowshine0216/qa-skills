// Task 5 (checklist 2, fix A4) — component-scoped requirements gate. A unit/scenario may
// declare `requires_object_components: [{ object, component_id?, capability? }]`; this module
// resolves WHERE that declaration comes from (frozen manifest execution unit vs the scenario's
// own parsed structure) and WHETHER each declared requirement is currently satisfied, consulting
// ONLY authoritative `entry.components[]` (componentReadiness.mjs's componentReady /
// deriveStatusFromComponents) — a legacy entry's cached `status`/`created` fields are NEVER
// consulted here, and an adapter-synthesized component (legacyObjectAdapter.mjs) never satisfies
// a requirement, by construction (its synthetic record never passes validateComponentRecord — see
// componentReady/deriveStatusFromComponents themselves). Absent any declaration, this gate is completely
// inert — `findUnmetObjectRequirement` on an empty/absent requirements list is always `null` —
// preserving today's ungated behavior for every run that never sets
// `requires_object_components` (regression pin, checklist 2 controller resolution).
//
// Extracted out of eligibility.mjs (rather than inlined) to keep that module's per-reason-code
// gate list short and under its own size budget — this is the one place object-requirement
// sourcing/lookup/satisfaction logic lives. Every export is a pure function of its arguments —
// no I/O; callers (eligibilityInputs.mjs's buildEligibilityInputs) do the
// manifest/scenario reads.
import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import { componentReady, deriveStatusFromComponents } from '../object-provisioning/componentReadiness.mjs'

// Pure: which declaration source wins for one unit. The frozen manifest's execution-unit entry
// (schema-2 manifests MAY carry `requires_object_components` per-unit, as pure passthrough data
// — manifestBuilder.mjs's own generation is untouched by this task) always wins over the
// scenario's own parsed field when both are present, because the manifest is frozen at Stage-6
// freeze time and is already the run's single source of truth for everything else eligibility
// reads (typed dependencies, checks) — a scenario-level field could only ever be stale by
// comparison. Either source absent (or not an array) contributes nothing toward that source;
// neither present at all — the ordinary case every existing run hits today — returns `[]`, which
// keeps the gate completely inert (see findUnmetObjectRequirement below).
export function resolveRequirements(scenario, manifestUnit) {
  if (Array.isArray(manifestUnit?.requires_object_components)) return manifestUnit.requires_object_components
  if (Array.isArray(scenario?.requires_object_components)) return scenario.requires_object_components
  return []
}

// Pure: id/name -> manifest entry lookup, keyed the same way every other object-provisioning
// consumer already keys entries (objectsManifest.mjs's incompleteObjectsAtHandoff /
// partialObjectsComponentGaps, legacyObjectAdapter.mjs's adaptLegacyEntry) — sub-object-v1's
// `.objects[]` by `id`, legacy `.strategy_objects[]` / `.standalone_files[]` by `name`. A
// missing or malformed manifest yields an empty lookup, never a throw.
export function buildObjectEntryLookup(manifest) {
  if (!manifest || typeof manifest !== 'object') return new Map()
  const entries = isSubObjectV1(manifest)
    ? (manifest.objects || [])
    : [...(manifest.strategy_objects || []), ...(manifest.standalone_files || [])]
  return new Map(entries.map((e) => [e.id ?? e.name, e]))
}

function lookupEntry(objectEntries, key) {
  if (!objectEntries) return undefined
  return objectEntries instanceof Map ? objectEntries.get(key) : objectEntries[key]
}

// Pure: unwrap a component to its authoritative record — same `c?.verification ?? c`
// pattern componentReady/hasFailedComponent/deriveStatusFromComponents use for the
// commit-time wrapper shape ({component_id, status, verification}); a bare record
// unwraps to itself. When a wrapper's own `status` disagrees with its nested
// `verification.status` (structurally impossible post-C2.2 validation, but hand-built
// fixture data can still construct it), the unwrapped record's status is what governs.
function unwrapComponent(c) {
  return c?.verification ?? c
}

function componentStatusOf(entry, componentId) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  const match = components.find((c) => c?.component_id === componentId)
  return unwrapComponent(match)?.status ?? null
}

// Pure: is ONE requirement satisfied right now, given the object entry it names? Three shapes
// (binding requirement 3 — the exact contract this gate exists to enforce):
//   - `component_id` present -> component-LEVEL: satisfied iff componentReady(entry,
//     component_id) — a PARTIAL object with the NAMED component ready satisfies this even
//     though a SIBLING component on the same object failed (componentReady only ever looks at
//     the one named id, never the object as a whole).
//   - `component_id` absent, `capability` present -> satisfied iff some READY component's
//     `verified_field` equals `capability` (narrow interpretation: a capability names a
//     verified FIELD, not a component id — a capability whose only matching component is
//     failed/unverified is unmet, even when other components on the object are ready for
//     something else).
//   - neither present -> object-LEVEL: satisfied iff the object's DERIVED status (over
//     `entry.components[]`, via deriveStatusFromComponents — never the cached `entry.status` /
//     `entry.created`, and never raw deriveObjectStatus over un-unwrapped wrappers) is
//     'created'. A 'partial' object never satisfies an object-level requirement, only a
//     fully-created one does.
// Every branch consults ONLY `entry.components[]` — a legacy entry with no components array (or
// one adapted by legacyObjectAdapter.mjs, whose synthetic record never passes
// validateComponentRecord) always reports unsatisfied here, by construction of componentReady /
// deriveStatusFromComponents — this module adds no separate "trust legacy status" fallback of
// its own.
function evaluateRequirement(requirement, entry) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  const objectStatus = deriveStatusFromComponents(components)

  if (requirement.component_id) {
    return {
      satisfied: componentReady(entry, requirement.component_id),
      detail: {
        object: requirement.object,
        component_id: requirement.component_id,
        component_status: componentStatusOf(entry, requirement.component_id),
        object_status: objectStatus,
      },
    }
  }

  if (requirement.capability) {
    const match = components.find(
      (c) => unwrapComponent(c)?.verified_field === requirement.capability && componentReady(entry, c?.component_id),
    )
    return {
      satisfied: Boolean(match),
      detail: {
        object: requirement.object,
        capability: requirement.capability,
        component_status: unwrapComponent(match)?.status ?? null,
        object_status: objectStatus,
      },
    }
  }

  return {
    satisfied: objectStatus === 'created',
    detail: { object: requirement.object, component_status: null, object_status: objectStatus },
  }
}

// Pure: the first unmet requirement in declaration order (deterministic — mirrors
// eligibility.mjs's own findUnmetDependency "first edge in list order" contract), or `null`
// when every declared requirement is satisfied — including the common case of an empty/absent
// `requirements` list, i.e. the gate stays completely inert whenever nothing was declared.
export function findUnmetObjectRequirement(requirements, objectEntries) {
  const list = Array.isArray(requirements) ? requirements : []
  for (const requirement of list) {
    const entry = lookupEntry(objectEntries, requirement.object)
    const { satisfied, detail } = evaluateRequirement(requirement, entry)
    if (!satisfied) return detail
  }
  return null
}
