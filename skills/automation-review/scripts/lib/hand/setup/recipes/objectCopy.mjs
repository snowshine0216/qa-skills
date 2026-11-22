// Recipe object.copy (SPEC-hand-check, Clarified 2026-11-22: runtime REST copies): ownedObjectRest.js
// copyObject's REST call at the failing commit, `POST api/objects/<sourceId>/copy?type=<numericType>`
// with `{ name, folderId }` under `X-MSTR-ProjectID`. The name is the script's own: the step's text,
// plus the epoch ms when the script appends `Date.now()`. The copy { id, type, projectId } is recorded in
// hand/secrets/<slug>.ids.json for object.delete (security audit H1).
const GUID = /^[0-9A-F]{32}$/i
const INVALID = Object.freeze({ ok: false, status: 'copy arguments invalid' })

const isName = (n) => n !== null && typeof n === 'object' && typeof n.text === 'string' && n.text !== '' && typeof n.epochMs === 'boolean'
const isValid = (a) => [a?.sourceId, a?.projectId, a?.folderId].every((id) => GUID.test(String(id))) &&
  Number.isInteger(a.numericType) && a.numericType > 0 && isName(a.name)

export const objectCopy = Object.freeze({
  name: 'object.copy',
  phase: 'setup',
  /** @param {{ step, now: () => Date }} ctx */
  prepare: async ({ step, now = () => new Date() }) => {
    const a = step.args
    if (!isValid(a)) return INVALID
    const name = a.name.epochMs ? `${a.name.text}${now().getTime()}` : a.name.text
    return { ok: true, input: { sourceId: a.sourceId, type: a.numericType, projectId: a.projectId, folderId: a.folderId, name } }
  },
  /** @param {{ rest, session, input, state }} ctx */
  run: async ({ rest, session, input, state }) => {
    const copied = await rest.copyObject(session, input)
    if (!copied.ok) return { ok: false, status: copied.status, state }
    const record = { id: copied.id, type: input.type, projectId: input.projectId }
    return { ok: true, status: 'ok', id: copied.id, name: input.name, state: { ...state, objects: [...state.objects, record] } }
  },
})
