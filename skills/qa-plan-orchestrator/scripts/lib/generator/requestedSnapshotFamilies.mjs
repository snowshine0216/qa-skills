// PURE: requested-only source families for a live Dynamic-template-v5 prepare.
// Wiki miss is allowed (never required). xf is not required at prepare — Phase 4.5
// still runs after the v5 draft. Figma follows the --figma-url / --figma-frames-dir
// stamps, not requested_source_families alone.

const FAMILY_ORDER = Object.freeze(['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'])

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function requestedSet(task) {
  const rows = Array.isArray(task?.requested_source_families) ? task.requested_source_families : []
  return new Set(rows.map((id) => String(id ?? '').trim().toLowerCase()).filter(Boolean))
}

function isRequiredFamily(id, task, requested) {
  if (id === 'jira' || id === 'github') return true
  if (id === 'confluence') return requested.has('confluence') || hasText(task?.seed_confluence_url)
  if (id === 'figma') return hasText(task?.seed_figma_url) || hasText(task?.provided_figma_frames_manifest)
  return false
}

export function requestedSnapshotFamilies(task = {}) {
  const requested = requestedSet(task)
  return FAMILY_ORDER.filter((id) => isRequiredFamily(id, task, requested))
}
