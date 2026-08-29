// I/O edge: load task/run, apply the pure generator stamp rules, write both
// files when a first-entry or leftover unstamped stamp is required.
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import {
  decideGeneratorStamp,
  readGeneratorStamp,
  withGeneratorStamp,
} from './generatorEnv.mjs'

const STAMP_VERBS = new Set(['generate', 'resume', 'refine'])

export async function applyGeneratorStamp({
  featureId,
  runDir,
  env = process.env,
  verb = 'generate',
}) {
  const state = await loadState(featureId, runDir)
  const decision = decideGeneratorStamp({ task: state.task, env, verb })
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
  const [featureId, runDir, verb] = process.argv.slice(2)
  if (!featureId || !runDir || !STAMP_VERBS.has(verb)) {
    console.error('Usage: node applyGeneratorStamp.mjs <ISSUE_KEY> <RUN_DIR> <generate|resume|refine>')
    process.exit(1)
  }
  applyGeneratorStamp({ featureId, runDir, verb }).catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
