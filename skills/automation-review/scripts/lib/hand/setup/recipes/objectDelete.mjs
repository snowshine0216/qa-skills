// Recipe object.delete (SPEC-hand-check, Clarified 2026-11-22: runtime REST copies): ownedObjectRest.js
// deleteObject's REST call, `DELETE api/objects/<id>?type=<numericType>` under the copy's project, for every
// copy this check's setup recorded and did not delete yet (hand/secrets/<slug>.ids.json, outside the
// agent's hand/<slug>/ folder: security audit H1). The step's arguments name nothing: no id is taken from it.
export const objectDelete = Object.freeze({
  name: 'object.delete',
  phase: 'cleanup',
  /** @param {{ state }} ctx */
  prepare: async ({ state }) => {
    const objects = state.objects.filter((o) => !state.deleted.includes(o.id))
    return { ok: true, input: { objects }, ...(objects.length === 0 ? { nothing: true } : {}) }
  },
  /** @param {{ rest, session, input, state }} ctx */
  run: async ({ rest, session, input, state }) => {
    const results = []
    for (const o of input.objects) results.push({ id: o.id, ...(await rest.deleteObject(session, o)) })
    const done = results.filter((r) => r.ok).map((r) => r.id)
    const failed = results.find((r) => !r.ok)
    const next = done.length > 0 ? { ...state, deleted: [...state.deleted, ...done] } : state
    return { ok: !failed, status: failed ? failed.status : 'ok', deleted: done.length, state: next }
  },
})
