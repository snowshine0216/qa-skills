// Recipe custom-app.create (SPEC-hand-check F1 shape (b)): createCustomApp's REST call,
// `POST api/v2/applications` with the body web-dossier's own getCustomAppBody gives (or the
// constants export holding it), evaluated at the failing commit; the id is the last segment of the
// Location header and the open URL is BasePage.openCustomAppById's app/config/<id>.
import { customAppUrl } from '../rest.mjs'

export const customAppCreate = Object.freeze({
  name: 'custom-app.create',
  phase: 'setup',
  /** @param {{ step, setup, runDir, evaluate }} ctx */
  prepare: async ({ step, setup, runDir, evaluate }) => {
    const body = evaluate({ runDir, setup, body: step.args?.body })
    const warning = body.warning ? { warning: body.warning } : {}
    return body.ok ? { ok: true, input: { body: body.value }, ...warning } : { ok: false, status: body.status, ...warning }
  },
  /** @param {{ rest, session, input, setup, state }} ctx */
  run: async ({ rest, session, input, setup, state }) => {
    const created = await rest.createApp(session, input.body)
    if (!created.ok) return { ok: false, status: created.status, state }
    return { ok: true, status: 'ok', id: created.id, openUrl: customAppUrl(setup.baseUrl, created.id), state: { ...state, created: [...state.created, created.id] } }
  },
})
