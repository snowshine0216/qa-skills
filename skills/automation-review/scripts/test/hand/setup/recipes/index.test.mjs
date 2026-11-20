// The closed recipe registry of hand-setup (SPEC-hand-check F1 shape (b)).
import { describe, expect, it } from 'vitest'
import { RECIPE_NAMES, recipeFor } from '../../../../lib/hand/setup/recipes/index.mjs'

const ID = '0A1B2C3D4E5F60718293A4B5C6D7E8F9'
const SETUP = { baseUrl: 'https://lib.test/MicroStrategyLibrary/', testRepo: { path: '/r', specRoot: 'tests/wdio' }, specFiles: 'evidence/_spec/7c8d9e0f' }
const BODY = { call: 'getCustomAppBody', module: 'tests/wdio/constants/customApp/customAppBody.js', args: { version: 'v1', name: 'x' } }
const fakeRest = (answers = {}) => {
  const calls = []
  return {
    calls,
    createApp: async (session, body) => { calls.push(['create', body]); return answers.create ?? { ok: true, id: ID } },
    deleteApp: async (session, id) => { calls.push(['delete', id]); return answers.delete ?? { ok: true } },
  }
}

describe('recipe registry', () => {
  it('is closed: custom-app.create and custom-app.delete only', () => {
    expect(RECIPE_NAMES).toEqual(['custom-app.create', 'custom-app.delete'])
    expect(recipeFor('custom-app.create').phase).toBe('setup')
    expect(recipeFor('custom-app.delete').phase).toBe('cleanup')
  })

  it.each(['shell', 'custom-app.update', '__proto__', 'constructor', ''])('refuses %j', (name) => {
    expect(recipeFor(name)).toBeNull()
  })
})

describe('custom-app.create', () => {
  const recipe = recipeFor('custom-app.create')

  it('prepares the body from the evaluator and posts it; the open URL is app/config/<id>', async () => {
    const evaluate = ({ body }) => ({ ok: true, value: { name: `${body.args.name}_abc123` } })
    const prepared = await recipe.prepare({ step: { args: { body: BODY } }, setup: SETUP, runDir: '/run', evaluate })
    expect(prepared).toEqual({ ok: true, input: { body: { name: 'x_abc123' } } })
    const rest = fakeRest()
    expect(await recipe.run({ rest, session: {}, input: prepared.input, setup: SETUP, state: { created: [], deleted: [] } }))
      .toEqual({ ok: true, status: 'ok', id: ID, openUrl: `https://lib.test/MicroStrategyLibrary/app/config/${ID}`, state: { created: [ID], deleted: [] } })
    expect(rest.calls).toEqual([['create', { name: 'x_abc123' }]])
  })

  it('a body the evaluator cannot give is a setup failure with its status', async () => {
    expect(await recipe.prepare({ step: { args: { body: BODY } }, setup: SETUP, runDir: '/run', evaluate: () => ({ ok: false, status: 'lodash not found in the test repo checkout' }) }))
      .toEqual({ ok: false, status: 'lodash not found in the test repo checkout' })
  })

  it('a refused create keeps the state and names the status', async () => {
    const out = await recipe.run({ rest: fakeRest({ create: { ok: false, status: 'create 403' } }), session: {}, input: { body: {} }, setup: SETUP, state: { created: [], deleted: [] } })
    expect(out).toEqual({ ok: false, status: 'create 403', state: { created: [], deleted: [] } })
  })
})

describe('custom-app.delete', () => {
  const recipe = recipeFor('custom-app.delete')

  it('deletes every app this check created and has not deleted yet', async () => {
    const state = { created: [ID, 'B'.repeat(32)], deleted: ['B'.repeat(32)] }
    const prepared = await recipe.prepare({ state })
    expect(prepared).toEqual({ ok: true, input: { ids: [ID] } })
    const rest = fakeRest()
    expect(await recipe.run({ rest, session: {}, input: prepared.input, setup: SETUP, state }))
      .toEqual({ ok: true, status: 'ok', deleted: 1, state: { created: state.created, deleted: ['B'.repeat(32), ID] } })
  })

  it('a failed delete names the status and keeps the app listed as not deleted', async () => {
    const state = { created: [ID], deleted: [] }
    const out = await recipe.run({ rest: fakeRest({ delete: { ok: false, status: 'delete 500' } }), session: {}, input: { ids: [ID] }, setup: SETUP, state })
    expect(out).toEqual({ ok: false, status: 'delete 500', deleted: 0, state })
  })
})
