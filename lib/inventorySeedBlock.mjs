// Pure: build the "## Existing Objects (inventory)" seed block for the qa-dep-classifier prompt.
// Empty input -> empty string (callers append only when non-empty). No I/O.
//
// Shared by qa-plan-orchestrator (Phase 7) and qa-browser-test (Stage 2): both dispatch the
// qa-dep-classifier with a `source: "inventory"` seed block so reused objects are emitted
// `created: true, reused_from_inventory: true` and skipped during creation. Lives in lib/ per
// the CLAUDE.md "used by 2+ skills -> lib/" decision guide (alongside env-id.mjs).

// A PARTIAL object (some components ready, some failed) syncs into the inventory with
// `capabilities[]` scoped to its ready components only (see inventorySyncHook.mjs). An entry
// built here carries that same scoping forward as `verified_capabilities` so the classifier
// can tell "this object exists" apart from "this object satisfies this exact capability" —
// without it, a plan needing a partial object's FAILED capability could be told to reuse it.
function verifiedCapabilitiesOf(m) {
  return Array.isArray(m.capabilities) ? m.capabilities.filter(Boolean) : []
}

export function buildInventorySeedBlock(matches) {
  if (!matches || matches.length === 0) return ''
  const entries = matches.map((m) => {
    const base = {
      source: 'inventory',
      name: m.name,
      object_type: m.object_type,
      folder_path: m.folder_path,
      object_id: m.object_id ?? null,
    }
    // Field-specific evidence: capabilities recorded on the inventory entry are
    // live-verified (ready components and/or observed probe results); their absence
    // makes the candidate name-only. A PARTIAL object records ONLY its ready
    // components, so an unlisted capability is never reuse-eligible.
    const caps = verifiedCapabilitiesOf(m)
    return caps.length ? { ...base, verified_capabilities: caps, capabilities: [...caps] } : base
  })
  const anyVerifiedCapabilities = entries.some((e) => 'verified_capabilities' in e)
  const capabilitiesSentence = anyVerifiedCapabilities
    ? ' When an entry lists `verified_capabilities`, reuse of that object for a fixture is valid ' +
      'ONLY when the fixture needs one of the capabilities listed there — a PARTIAL object\'s ' +
      'unlisted capabilities are not reuse-eligible.'
    : ''
  return [
    '',
    '## Existing Objects (inventory)',
    '',
    'These objects already exist in the test environment. For any fixture an existing object',
    'satisfies, emit it with `created: true` and `reused_from_inventory: true`, preserving its',
    '`folder_path`/`object_id` — do NOT add it to the creation work. You still decide whether each',
    `existing object actually satisfies a needed fixture.${capabilitiesSentence}`,
    '',
    'Evidence is field-specific: a candidate listing observed `capabilities` verifies reuse and',
    'those capabilities only; a name-only candidate never proves capability or authorability —',
    'never upgrade feasibility solely because the same object name exists.',
    '',
    '```json',
    JSON.stringify(entries, null, 2),
    '```',
  ].join('\n')
}
