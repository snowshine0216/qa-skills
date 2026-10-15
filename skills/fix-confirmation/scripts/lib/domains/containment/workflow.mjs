import { runFixConfirmation } from '../confirmation/workflow.mjs'
import { projectContainment } from './projection.mjs'
import { readContainment, absentContainment } from './read.mjs'
import { validateInput } from '../confirmation/contract.mjs'
import { failedResponse } from '../confirmation/failure.mjs'

export async function runContainmentConfirmation(input, dependencies = {}) {
  try {
    validateInput(input)
    if ('containment' in input || (input.trackedFixes !== undefined && (!Array.isArray(input.trackedFixes) ||
      input.trackedFixes.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#[1-9]\d*$/.test(id))))) throw new Error('INVALID_CONTRACT')
  } catch (error) { return failedResponse(error, { exitCode: 1 }) }
  if (!dependencies.store?.append || !dependencies.store?.read || typeof dependencies.executor !== 'function') {
    return failedResponse(new Error('Missing dependency'), { exitCode: 2 })
  }
  const supplied = input.resume ? input : { ...input,
    containment: projectContainment(await readContainment(input, dependencies.containmentSource), input) }
  const result = await runFixConfirmation(supplied, dependencies)
  try {
    const saved = result.workId ? await dependencies.store.read(result.workId, { revision: result.revisionId }) : null
    const containment = result.export?.snapshot.containment ?? saved?.snapshot.containment ??
      projectContainment(absentContainment('not-read', 'No containment snapshot attached to this saved work'), saved?.snapshot ?? input)
    return { ...result, containment, containmentPersistence: result.export?.snapshot.containment ? 'unsaved' :
      saved?.snapshot.containment ? 'saved' : 'not-attached' }
  } catch (error) { return { ...failedResponse(error), workId: result.workId, checkpoint: result,
    containment: null, containmentPersistence: 'unknown' } }
}
