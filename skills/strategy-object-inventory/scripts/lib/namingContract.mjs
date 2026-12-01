// Pure: the object naming contract. A report or dashboard that QA creates carries its type in its name
// (RPT_…, DSH_…), so a reader of a plan, a run or the inventory knows what an object is without opening it.
// Only new rows are held to it (see verbs.mjs); objects found by a scan keep whatever name they have.

export const OBJECT_NAME_PREFIXES = Object.freeze({ report: 'RPT_', dashboard: 'DSH_' })

export function namingProblems(object) {
  const prefix = OBJECT_NAME_PREFIXES[object?.object_type]
  if (!prefix) return []
  const name = String(object.name ?? '')
  return name.startsWith(prefix) ? [] : [`${object.object_type} name ${name} must start with ${prefix}`]
}
