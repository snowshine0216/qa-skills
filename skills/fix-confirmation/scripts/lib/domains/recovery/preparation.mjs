import { prepareWork } from '../confirmation/continuation.mjs'
import { recoverUnsavedIntake } from './failure.mjs'

export async function prepareRecoverableWork(input, dependencies) {
  let initial = true, firstFailure = null
  const store = { ...dependencies.store, read: async (...args) => {
    const first = initial
    initial = false
    try { return await dependencies.store.read(...args) }
    catch (error) { if (first) firstFailure = error; throw error }
  } }
  try { return await prepareWork(input, { ...dependencies, store }) }
  catch (error) {
    if (!firstFailure) throw error
    return { result: await recoverUnsavedIntake(error, input, { clock: dependencies.clock, source: dependencies.source }) }
  }
}
