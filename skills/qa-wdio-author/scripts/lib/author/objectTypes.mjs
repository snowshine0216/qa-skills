// PURE: role → Library object type for objects.js (ticket 15). Bind-map has no type.

export const OBJECT_TYPE_BY_ROLE = Object.freeze({
  homeDashboard: 55,
  homeReport: 3,
  folderDocument: 55,
  folderReport: 3,
})

export function typeForRole(role) {
  return OBJECT_TYPE_BY_ROLE[role]
}
