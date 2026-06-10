// Pure: the single home for sub-object-v1 (matrix variant) knowledge.
// No I/O. Detection, structural parse, per-page build order, scenario derivation,
// chapter-gate, id-keyed status update, rollup, and recipe-status reconciliation.
// Stage runners detect via isSubObjectV1() at the read edge and route here; the
// legacy strategy_objects[]/standalone_files[] path is never touched.

export function isSubObjectV1(manifest) {
  return !!manifest
    && typeof manifest === 'object'
    && manifest.schema_version === 'sub-object-v1'
    && Array.isArray(manifest.objects)
}

const DEFAULT_GATE = {
  type: 'chapter-asc',
  prerequisites: [{ name: 'freeform-layout-authoring', blocksLayout: 'freeform-layout' }],
}

function indexObjects(objects) {
  const byId = {}
  for (const o of objects) {
    if (byId[o.id]) throw new Error(`parseMatrix: duplicate object id "${o.id}"`)
    byId[o.id] = o
  }
  return byId
}

function flattenPages(chapters) {
  return chapters.flatMap((c) =>
    (c.pages || []).map((p) => ({
      id: p.id,
      label: p.label,
      chapter: c.n,
      placement: p.placement,
      layout: p.layout,
      operations: p.operations || [],
      objectIds: p.objects || [],
    })),
  )
}

function detectCycle(objectsById) {
  const state = {} // id -> 'visiting' | 'done'
  const walk = (id) => {
    if (state[id] === 'done') return
    if (state[id] === 'visiting') throw new Error(`parseMatrix: containment cycle at "${id}"`)
    state[id] = 'visiting'
    const parent = objectsById[id]?.parent
    if (parent && objectsById[parent]) walk(parent)
    state[id] = 'done'
  }
  for (const id of Object.keys(objectsById)) walk(id)
}

function validateStructure(pages, objectsById) {
  for (const page of pages) {
    for (const oid of page.objectIds) {
      if (!objectsById[oid]) {
        throw new Error(`parseMatrix: page "${page.id}" references object "${oid}" not in objects[]`)
      }
    }
  }
  for (const o of Object.values(objectsById)) {
    if (o.parent != null && !objectsById[o.parent]) {
      throw new Error(`parseMatrix: object "${o.id}" parent "${o.parent}" is non-existent`)
    }
  }
  detectCycle(objectsById)
}

export function parseMatrix(manifest) {
  if (!isSubObjectV1(manifest)) {
    throw new Error('parseMatrix: not a sub-object-v1 manifest')
  }
  const objectsById = indexObjects(manifest.objects)
  const dashboards = manifest.objects.filter((o) => o.type === 'dashboard')
  if (dashboards.length !== 1) {
    throw new Error(`parseMatrix: expected exactly 1 dashboard, found ${dashboards.length}`)
  }
  const dash = dashboards[0]
  // F4: chapters must be present and non-empty
  if (!Array.isArray(manifest.chapters) || manifest.chapters.length === 0) {
    throw new Error('parseMatrix: sub-object-v1 manifest must have a non-empty chapters[]')
  }
  const chapters = manifest.chapters
  const chaptersInOrder = chapters.map((c) => ({
    n: c.n, name: c.name, kind: c.kind, scope: c.scope,
    pages: (c.pages || []).map((p) => p.id),
  }))
  const pages = flattenPages(chapters)
  validateStructure(pages, objectsById)
  // F5: verify that every page id in chaptersInOrder[].pages is resolvable in the flattened pages.
  // chaptersInOrder is derived from chapters; pages is derived from flattenPages(chapters).
  // These should always align when the JSON is well-formed; this guard provides a clear error
  // rather than a raw TypeError in formatMatrixInventory when they don't.
  const pageIds = new Set(pages.map((p) => p.id))
  for (const c of chapters) {
    for (const p of (c.pages || [])) {
      if (!pageIds.has(p.id)) {
        throw new Error(`parseMatrix: chapter ${c.n} references page "${p.id}" which is not in the flattened pages`)
      }
    }
  }
  return {
    schema: 'sub-object-v1',
    dashboard: {
      id: dash.id, name: dash.name,
      target_location: manifest.environment?.target_location ?? null,
      status: dash.status, created: dash.created === true,
    },
    chaptersInOrder,
    pages,
    objectsById,
    gate: manifest.gate ?? DEFAULT_GATE,
  }
}

export function buildOrderWithinPage(page, objectsById) {
  const onPage = new Set(page.objectIds)
  const sorted = []
  const placed = new Set()
  const visiting = new Set()
  const visit = (id) => {
    if (placed.has(id)) return
    if (visiting.has(id)) throw new Error(`buildOrderWithinPage: cycle at "${id}" on page "${page.id}"`)
    visiting.add(id)
    const parent = objectsById[id]?.parent
    if (parent && onPage.has(parent)) visit(parent)
    visiting.delete(id)
    placed.add(id)
    sorted.push(objectsById[id])
  }
  for (const id of page.objectIds) visit(id)
  return sorted
}

// Data, not behavior. Each entry = a `kind` (or gate-prerequisite key) with a VERIFIED
// create/bind recipe in skills/strategy-test. Sourced from the dashboard-authoring topics.
// Keep small; add a comment naming the strategy-test file each derives from.
export const KNOWN_VERIFIED_KINDS = new Set([
  'Element / Value Filter',       // selector-catalog.md (insert + source/target bind)
  'Attribute / Metric Selector',  // selector-catalog.md
  'Panel Selector',               // panel-stack.md
  'Information Window',            // dashboard-authoring/information-window.md (insert verified)
  'Selector Window',              // dashboard-authoring/information-window.md
  'Panel Stack',                  // dashboard-authoring/panel-stack.md
  'Grid',                         // dashboard-authoring/default-grid.md + panel-grid-bind.md
  'freeform-layout user-group',   // dashboard-authoring/groups.md
  'freeform-layout-authoring',    // dashboard-authoring/layout-modes.md (gate prerequisite key)
])

// F7: accept a pre-computed scenarios array to avoid O(n²) rebuilds.
// Callers that invoke isScenarioUnblocked in a loop should derive allScenarios once
// via scenariosFromMatrix(model) and pass it in. The 3-arg form (no allScenarios) is
// retained for backward-compat: it computes the list internally (one-off calls only).
export function isScenarioUnblocked(scenario, passedSet, model, allScenarios, opts = {}) {
  // Plan C: under parallel dispatch, per-lane sessions give full per-scenario isolation
  // (no shared mutable state), so the chapter-asc *ordering* is dropped. The
  // prerequisite-capability gate below is KEPT — it blocks a scenario whose layout needs
  // an unverified recipe regardless of ordering.
  if (!opts.dropChapterOrdering && model.gate?.type === 'chapter-asc') {
    const scenarios = allScenarios ?? scenariosFromMatrix(model)
    const lower = scenarios.filter((s) => s.chapter < scenario.chapter)
    if (!lower.every((s) => passedSet.has(s.id))) return false
  }
  const prereqs = model.gate?.prerequisites || []
  for (const pre of prereqs) {
    if (pre.blocksLayout === scenario.layout && !KNOWN_VERIFIED_KINDS.has(pre.name)) {
      return false
    }
  }
  return true
}

function opSlug(op) {
  return op.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function pageMinor(pageId) {
  return pageId.includes('.') ? pageId.split('.').slice(1).join('.') : pageId
}

export function scenariosFromMatrix(model) {
  return model.pages.flatMap((page) =>
    page.operations.map((op) => ({
      id: `c${page.chapter}p${pageMinor(page.id)}-${opSlug(op)}`,
      chapter: page.chapter,
      page: page.id,
      label: page.label,
      operation: op,
      layout: page.layout,
      uses: [...page.objectIds],
    })),
  )
}

export function updateObjectCreated(manifest, id, fields) {
  if (!manifest.objects.some((o) => o.id === id)) {
    throw new Error(`updateObjectCreated: unknown object id "${id}"`)
  }
  const objects = manifest.objects.map((o) => (o.id === id ? { ...o, ...fields } : o))
  return { ...manifest, objects }
}

export function statusRollup(model) {
  const byPage = {}
  const byChapter = {}
  const byStatus = {}
  const tally = (bucket, key) => {
    bucket[key] = (bucket[key] || 0) + 1
  }
  for (const page of model.pages) {
    const p = { total: 0, created: 0 }
    for (const oid of page.objectIds) {
      const o = model.objectsById[oid]
      p.total += 1
      if (o.created === true) p.created += 1
    }
    byPage[page.id] = p
    const c = byChapter[page.chapter] || { total: 0, created: 0 }
    byChapter[page.chapter] = { total: c.total + p.total, created: c.created + p.created }
  }
  for (const o of Object.values(model.objectsById)) {
    tally(byStatus, o.status)
  }
  return { byPage, byChapter, byStatus }
}

export function recipeStatusMismatches(model, coverageMap) {
  return Object.values(model.objectsById)
    .filter((o) => o.status === 'creation_recipe_unverified' && coverageMap.has(o.kind))
    .map((o) => ({ id: o.id, kind: o.kind, status: o.status }))
}

export function pageBuildUnits(model) {
  return model.pages.map((page) => ({
    pageId: page.id,
    label: page.label,
    chapter: page.chapter,
    placement: page.placement,
    layout: page.layout,
    operations: page.operations,
    objects: buildOrderWithinPage(page, model.objectsById),
  }))
}
