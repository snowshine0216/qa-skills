import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { saveJson } from '../../lib/daily/package.mjs'
import { expect, test } from 'vitest'
import { daily } from '../../lib/daily/run.mjs'
import { space, render } from './fixtures/space.mjs'
import { emptyStore } from './fixtures/binding.mjs'
import { input, families, runDir, freezeCollection, advance, answerCurrent, storeBytes, noReaders,
  phases, interrupt, faultFor, renderFor } from './fixtures/candidate-intent.mjs'
const execute = (s, store, deps = {}) => daily(input, { store, fixtureRoot: `${s.root}/store`, readers: noReaders, render, ...deps })
const cases = families.flatMap(family => phases.map(phase => [family.name, phase, family]))
test.each(cases)('%s foreign confirmed advance is preserved after %s', async (name, phase, family) => {
  const s = space()
  try {
    const store = emptyStore(s)
    freezeCollection(s)
    await expect(execute(s, interrupt(store, family, phase), {
      render: renderFor(phase) ?? render, fault: faultFor(phase),
    })).rejects.toThrow('CRASH')
    await advance(store, name)
    expect(await answerCurrent(store, name)).toMatchObject({ refused: [], saved: [expect.anything()] })
    const before = storeBytes(s)
    const retry = execute(s, store)
    if (['before-first-mutation', 'after-candidate', 'after-index'].includes(phase)) {
      await expect(retry).rejects.toThrow('DAILY_CANDIDATE_CONFLICT')
    } else expect((await retry).exitCode).toBe(0)
    expect(storeBytes(s)).toEqual(before)
  } finally { s.cleanup() }
})
test.each(cases)('%s clean recovery at %s repairs indexes without duplicate history', async (_, phase, family) => {
  const s = space()
  try {
    const store = emptyStore(s)
    freezeCollection(s)
    await expect(execute(s, interrupt(store, family, phase), {
      render: renderFor(phase) ?? render, fault: faultFor(phase),
    })).rejects.toThrow('CRASH')
    const recovered = await execute(s, store)
    expect(recovered.exitCode).toBe(0)
    for (const candidate of families) {
      expect((await store.read(candidate.id)).history).toHaveLength(1)
      expect((await store.read(candidate.index)).snapshot.entries).toContain(candidate.id)
    }
    const before = storeBytes(s)
    expect((await execute(s, store)).replay).toBe(true)
    expect(storeBytes(s)).toEqual(before)
  } finally { s.cleanup() }
})
test.each(families)('$name CAS refuses foreign candidate advancement after precheck', async family => {
  const s = space()
  try {
    const store = emptyStore(s)
    freezeCollection(s)
    let foreignBytes
    const interleaved = { ...store, append: async request => {
      if (request.id !== family.id) return store.append(request)
      await advance(store, family.name)
      expect(await answerCurrent(store, family.name)).toMatchObject({ refused: [] })
      foreignBytes = storeBytes(s)
      return store.append(request)
    } }
    await expect(execute(s, interleaved)).rejects.toThrow('DAILY_CANDIDATE_CONFLICT')
    expect(storeBytes(s)).toEqual(foreignBytes)
  } finally { s.cleanup() }
})

test.each(phases.filter(phase => phase !== 'after-index'))('existing candidate baselines recover cleanly at %s', async phase => {
  const s = space()
  try {
    const store = emptyStore(s)
    for (const family of families) await advance(store, family.name)
    freezeCollection(s)
    await expect(execute(s, interrupt(store, families[2], phase), {
      render: renderFor(phase) ?? render, fault: faultFor(phase),
    })).rejects.toThrow('CRASH')
    expect((await execute(s, store)).exitCode).toBe(0)
    for (const family of families) expect((await store.read(family.id)).history).toHaveLength(2)
  } finally { s.cleanup() }
})
test('multiple observations for one R recover after its first candidate write', async () => {
  const s = space()
  try {
    const store = emptyStore(s)
    freezeCollection(s)
    const path = join(runDir(s), 'source/collection.json')
    const collection = JSON.parse(readFileSync(path))
    const close = collection.observations.find(item => item.kind === 'ai-close')
    saveJson(path, { ...collection, observations: [...collection.observations, { ...close, signal: 'label', hasLabel: true }] })
    await expect(execute(s, interrupt(store, families[1], 'after-candidate'))).rejects.toThrow('CRASH')
    expect((await execute(s, store)).exitCode).toBe(0)
    const candidate = await store.read(families[1].id)
    expect(candidate.snapshot.signal).toBe('label')
    expect(candidate.history).toHaveLength(2)
  } finally { s.cleanup() }
})

test('legacy interrupted run without an intent refuses rather than rebasing collected facts', async () => {
  const s = space()
  try {
    const store = emptyStore(s)
    freezeCollection(s)
    await expect(execute(s, interrupt(store, families[2], 'after-candidate'))).rejects.toThrow('CRASH')
    rmSync(join(runDir(s), 'work/candidate-intent.json'))
    await advance(store, 'D')
    expect(await answerCurrent(store, 'D')).toMatchObject({ refused: [], saved: [expect.anything()] })
    const before = storeBytes(s)
    await expect(execute(s, store)).rejects.toThrow('DAILY_CANDIDATE_CONFLICT')
    expect(storeBytes(s)).toEqual(before)
  } finally { s.cleanup() }
})
