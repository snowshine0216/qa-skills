// Recipe custom-app.delete (SPEC-hand-check F1 shape (b)): deleteCustomApp's REST call,
// `DELETE api/objects/<id>?type=78`, for every app this check's setup created and did not delete
// yet (hand/secrets/<slug>.ids.json, outside the agent's hand/<slug>/ folder: security audit H1). The agent passes no id.
export const customAppDelete = Object.freeze({
  name: 'custom-app.delete',
  phase: 'cleanup',
  /** @param {{ state }} ctx */
  prepare: async ({ state }) => {
    const ids = state.created.filter((id) => !state.deleted.includes(id))
    return { ok: true, input: { ids }, ...(ids.length === 0 ? { nothing: true } : {}) }
  },
  /** @param {{ rest, session, input, state }} ctx */
  run: async ({ rest, session, input, state }) => {
    const results = []
    for (const id of input.ids) results.push({ id, ...(await rest.deleteApp(session, id)) })
    const done = results.filter((r) => r.ok).map((r) => r.id)
    const failed = results.find((r) => !r.ok)
    const next = done.length > 0 ? { ...state, deleted: [...state.deleted, ...done] } : state
    return { ok: !failed, status: failed ? failed.status : 'ok', deleted: done.length, state: next }
  },
})
