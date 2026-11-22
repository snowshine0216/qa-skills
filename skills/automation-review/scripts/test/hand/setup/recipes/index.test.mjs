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
  it('is closed: the custom-app pair and the runtime REST copy pair (clarified 2026-11-22)', () => {
    expect(RECIPE_NAMES).toEqual(['custom-app.create', 'custom-app.delete', 'object.copy', 'object.delete'])
    expect(recipeFor('custom-app.create').phase).toBe('setup')
    expect(recipeFor('custom-app.delete').phase).toBe('cleanup')
    expect(recipeFor('object.copy').phase).toBe('setup')
    expect(recipeFor('object.delete').phase).toBe('cleanup')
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

  it('nothing created is nothing to do', async () => {
    expect(await recipe.prepare({ state: { created: [ID], deleted: [ID] } })).toEqual({ ok: true, input: { ids: [] }, nothing: true })
  })
})

// Clarified 2026-11-22: runtime REST copies (ownedObjectRest.js copyObject / deleteObject).
const P = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const SRC = '0DAA9C668B4921FB3172AC883B4CC147'
const FOLDER = '5D078F27E34F3FA2F407DBAD10C111E5'
const COPY_ARGS = Object.freeze({ as: 'noDeps', sourceId: SRC, sourceName: 'RPT_NoDeps', numericType: 3, projectId: P, folderId: FOLDER, name: { text: 'RPT_NoDeps_TC10_', epochMs: true } })
const EMPTY = Object.freeze({ created: [], deleted: [], objects: [] })
const objectRest = (answers = {}) => {
  const calls = []
  return {
    calls,
    copyObject: async (session, input) => { calls.push(['copy', input]); return answers.copy ?? { ok: true, id: ID } },
    deleteObject: async (session, input) => { calls.push(['delete', input]); return answers.delete ?? { ok: true } },
  }
}

describe('object.copy', () => {
  const recipe = recipeFor('object.copy')
  const now = () => new Date(1795568400000)

  it('names the copy <source>_<suffix>_<epoch ms> and records it (id, type, project) for cleanup', async () => {
    const prepared = await recipe.prepare({ step: { args: COPY_ARGS }, setup: SETUP, now })
    expect(prepared).toEqual({ ok: true, input: { sourceId: SRC, type: 3, projectId: P, folderId: FOLDER, name: 'RPT_NoDeps_TC10_1795568400000' } })
    const rest = objectRest()
    expect(await recipe.run({ rest, session: {}, input: prepared.input, setup: SETUP, state: EMPTY }))
      .toEqual({ ok: true, status: 'ok', id: ID, name: 'RPT_NoDeps_TC10_1795568400000', state: { ...EMPTY, objects: [{ id: ID, type: 3, projectId: P }] } })
    expect(rest.calls).toEqual([['copy', prepared.input]])
  })

  it('an exact name stays as written', async () => {
    const prepared = await recipe.prepare({ step: { args: { ...COPY_ARGS, name: { text: 'RPT_S1', epochMs: false } } }, setup: SETUP, now })
    expect(prepared.input.name).toBe('RPT_S1')
  })

  it.each([
    ['a source that is not a GUID', { sourceId: '../x' }],
    ['a folder that is not a GUID', { folderId: 'root' }],
    ['a project that is not a GUID', { projectId: '' }],
    ['a type that is not a positive integer', { numericType: '3&x' }],
    ['a name that is not { text, epochMs }', { name: 'RPT' }],
  ])('refuses %s before any request', async (_, over) => {
    expect(await recipe.prepare({ step: { args: { ...COPY_ARGS, ...over } }, setup: SETUP, now })).toEqual({ ok: false, status: 'copy arguments invalid' })
  })

  it('a refused copy keeps the state and names the status', async () => {
    const out = await recipe.run({ rest: objectRest({ copy: { ok: false, status: 'copy 403' } }), session: {}, input: {}, setup: SETUP, state: EMPTY })
    expect(out).toEqual({ ok: false, status: 'copy 403', state: EMPTY })
  })
})

describe('object.delete', () => {
  const recipe = recipeFor('object.delete')
  const B = 'B'.repeat(32)

  it('deletes only the copies this check recorded and has not deleted yet (H1: from the state, never the step)', async () => {
    const state = { created: [], deleted: [B], objects: [{ id: ID, type: 3, projectId: P }, { id: B, type: 3, projectId: P }] }
    const prepared = await recipe.prepare({ step: { args: { id: 'C'.repeat(32) } }, state })
    expect(prepared).toEqual({ ok: true, input: { objects: [{ id: ID, type: 3, projectId: P }] } })
    const rest = objectRest()
    expect(await recipe.run({ rest, session: {}, input: prepared.input, setup: SETUP, state }))
      .toEqual({ ok: true, status: 'ok', deleted: 1, state: { ...state, deleted: [B, ID] } })
    expect(rest.calls).toEqual([['delete', { id: ID, type: 3, projectId: P }]])
  })

  it('nothing recorded is nothing to do', async () => {
    expect(await recipe.prepare({ step: { args: {} }, state: EMPTY })).toEqual({ ok: true, input: { objects: [] }, nothing: true })
  })

  it('a failed delete names the status and keeps the copy listed as not deleted', async () => {
    const state = { ...EMPTY, objects: [{ id: ID, type: 3, projectId: P }] }
    const out = await recipe.run({ rest: objectRest({ delete: { ok: false, status: 'delete 500' } }), session: {}, input: { objects: state.objects }, setup: SETUP, state })
    expect(out).toEqual({ ok: false, status: 'delete 500', deleted: 0, state })
  })
})
