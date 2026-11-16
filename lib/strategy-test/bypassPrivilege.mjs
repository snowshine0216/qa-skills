// lib/strategy-test/bypassPrivilege.mjs
// Pure: decide whether a Library session holds an ACL-bypass privilege.
//
// A test account with either privilege below never hits an object-ACL check,
// so ACL and multi-user defects stay invisible (BCFR-6784: an old derived
// element only its author could execute passed every bypass-user run).
// "Use Translation Editor bypass" (231) is unrelated to ACLs and is not listed.

export const BYPASS_PRIVILEGES = Object.freeze([
  Object.freeze({ id: '16', name: 'Bypass all object security access checks' }),
  Object.freeze({ id: '61', name: 'Bypass schema objects security access checks' }),
])

const BYPASS_IDS = new Set(BYPASS_PRIVILEGES.map((p) => p.id))

function grantedProjectIds(privilege, projectId) {
  const projects = (privilege.projects ?? [])
    .filter((p) => p.isAllowed === true)
    .filter((p) => !projectId || p.id === projectId)
  return projects.map((p) => p.id)
}

// An entry without a project list is counted as held: fail closed.
function isGranted(privilege, projectIds) {
  if (!Array.isArray(privilege.projects)) return true
  return projectIds.length > 0
}

// `sessionPrivileges` is the GET /api/sessions/privileges body.
export function findBypassGrants(sessionPrivileges, { projectId } = {}) {
  if (!Array.isArray(sessionPrivileges?.privileges)) {
    throw new Error('session privileges response has no privileges array')
  }
  return sessionPrivileges.privileges
    .filter((p) => BYPASS_IDS.has(String(p.id)))
    .map((p) => ({ privilege: p, projectIds: grantedProjectIds(p, projectId) }))
    .filter(({ privilege, projectIds }) => isGranted(privilege, projectIds))
    .map(({ privilege, projectIds }) => ({
      id: String(privilege.id),
      name: privilege.name,
      projectIds,
    }))
}

export function evaluateAccount({ account, sessionPrivileges, projectId }) {
  const grants = findBypassGrants(sessionPrivileges, { projectId })
  return { account, verdict: grants.length > 0 ? 'rejected' : 'allowed', grants }
}
