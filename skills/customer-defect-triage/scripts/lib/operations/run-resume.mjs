import { dirname } from 'node:path'
import { guardedPath, readText, withFsDeps } from '../journal/io.mjs'
import { runOnce } from './run-once.mjs'

const readResult = async (path, deps) => {
  const text = await readText(guardedPath(dirname(path), path), deps)
  return text ? JSON.parse(text) : null
}

export const resumeRun = async (input, runtime = {}) => {
  const io = withFsDeps({
    ...runtime,
    now: typeof runtime.now === 'function' ? runtime.now : () => input.now,
  })
  const result = input.result ?? (input.resultPath ? await readResult(input.resultPath, io) : null)
  if (!result) throw new Error('resume requires result evidence')
  return runOnce({ ...input, proposalNeeded: false, resuming: true, result }, io)
}
