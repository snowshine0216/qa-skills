// The open URL hand-setup prints once, after all setup steps (SPEC-hand-check, Clarified 2026-11-22:
// runtime REST copies), pure. The setup step whose `args.open` is set opens what it created the way
// web-dossier's LibraryPage does at the failing commit:
//   openDossierById / editDossierByUrl / editReportByUrl:
//     app/config/<appId>/<projectId>/<id><suffix> when the script passes an applicationId the setup
//     created (open.app = the `as` of that custom-app.create step), else app/<projectId>/<id><suffix>.
// No step opens → the first step's own openUrl (custom-app.create: app/config/<id>). Anything that
// does not fit (an unknown app, suffix, or a project / id that is not a GUID) → null.
const GUID = /^[0-9A-F]{32}$/i
const SUFFIXES = new Set(['', '/edit'])

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const withSlash = (baseUrl) => (baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`)

/** LibraryPage's object URL under the base URL. */
export const objectUrl = (baseUrl, { appId, projectId, id, suffix }) => {
  const path = appId ? `app/config/${appId}/${projectId}/${id}${suffix}` : `app/${projectId}/${id}${suffix}`
  return new URL(path, withSlash(baseUrl)).toString()
}

const isOpen = (open) => isObject(open) && SUFFIXES.has(open.suffix) && GUID.test(String(open.projectId)) &&
  (open.app === null || typeof open.app === 'string')

// The id of the custom app the open names (null: none named), or undefined when no step created it.
const appIdOf = (open, steps, results) => {
  if (open.app === null) return null
  const index = steps.findIndex((s) => s.recipe === 'custom-app.create' && s.args?.as === open.app)
  const id = index >= 0 ? results[index]?.id : undefined
  return GUID.test(String(id)) ? id : undefined
}

/**
 * @param {string} baseUrl the pinned base URL
 * @param {object[]} steps the setup steps, in order
 * @param {object[]} results their results ({ id, openUrl? }), same order
 * @returns {string | null}
 */
export const finalOpenUrl = (baseUrl, steps, results) => {
  const index = steps.findIndex((s) => s.args?.open !== undefined)
  if (index < 0) return results[0]?.openUrl ?? null
  const { open } = steps[index].args
  if (!isOpen(open)) return null
  const appId = appIdOf(open, steps, results)
  const id = results[index]?.id
  if (appId === undefined || !GUID.test(String(id))) return null
  return objectUrl(baseUrl, { appId, projectId: open.projectId, id, suffix: open.suffix })
}
