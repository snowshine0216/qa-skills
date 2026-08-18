// I/O edge: load task/run, apply the pure generator stamp rules, write both
// files when a first-entry or one-shot comprehensive stamp is required.
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import {
  decideGeneratorStamp,
  readGeneratorStamp,
  withGeneratorStamp,
} from './generatorEnv.mjs'

export async function applyGeneratorStamp({ featureId, runDir, env = process.env }) {
  const state = await loadState(featureId, runDir)
  const decision = decideGeneratorStamp({ task: state.task, env })
  if (decision.action === 'refuse') {
    throw new Error(decision.error)
  }
  if (decision.action === 'keep') {
    return {
      action: 'keep',
      generator: readGeneratorStamp(state.task),
      ...state,
    }
  }

  const stamped = withGeneratorStamp({
    task: state.task,
    run: state.run,
    generator: decision.generator,
  })
  const next = { ...state, ...stamped }
  await saveState(next)
  return { action: 'stamp', generator: decision.generator, ...next }
}

if (isMainModule(import.meta.url)) {
  const [featureId, runDir] = process.argv.slice(2)
  if (!featureId || !runDir) {
    console.error('Usage: node applyGeneratorStamp.mjs <ISSUE_KEY> <RUN_DIR>')
    process.exit(1)
  }
  applyGeneratorStamp({ featureId, runDir }).catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
