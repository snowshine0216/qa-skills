// Pure: build and deduplicate object creation manifest from test plan scenarios.

// Pure: deduplicate objects by type + name, keeping first occurrence
export function deduplicateObjects(objects) {
  const seen = new Set()
  return objects.filter((obj) => {
    const key = `${obj.object_type}::${obj.object_name}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// Pure: build object manifest from scenarios, tracking which scenarios need each object.
// Preserves prereq_kind field, defaulting to 'platform' when missing.
export function buildObjectManifest(scenarios) {
  const objectMap = new Map() // key → { object, needed_by[] }

  for (const scenario of scenarios) {
    const needs = scenario.needs_objects ?? []
    for (const obj of needs) {
      const key = `${obj.object_type}::${obj.object_name}`
      if (objectMap.has(key)) {
        objectMap.get(key).needed_by.push(scenario.id)
      } else {
        objectMap.set(key, {
          object: { ...obj, prereq_kind: obj.prereq_kind || 'platform' },
          needed_by: [scenario.id],
        })
      }
    }
  }

  const objects = [...objectMap.values()].map(({ object, needed_by }) => ({
    ...object,
    needed_by,
  }))

  return { objects, total: objects.length }
}

// Pure: filter to only platform objects (dashboards, reports, prompts, etc.)
export function filterPlatformObjects(objects) {
  return objects.filter((obj) => (obj.prereq_kind || 'platform') !== 'standalone')
}

// Pure: filter to only standalone objects (test data files)
export function filterStandaloneObjects(objects) {
  return objects.filter((obj) => obj.prereq_kind === 'standalone')
}
