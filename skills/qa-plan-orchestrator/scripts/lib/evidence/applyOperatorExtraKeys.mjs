// I/O edge: load task/run, apply the pure Operator extra key stamp, write when
// the union adds a key. Refuse / usage errors throw and leave disk unchanged.
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import {
  decideOperatorExtraKeys,
  readOperatorExtraKeyCli,
  withOperatorExtraKeys,
} from './operatorExtraKeys.mjs'

export async function applyOperatorExtraKeys({
  featureId,
  runDir,
  env = process.env,
}) {
  const cli = readOperatorExtraKeyCli(env)
  const state = await loadState(featureId, runDir)
  const decision = decideOperatorExtraKeys({
    task: state.task,
    rawTokens: cli.present ? cli.rawTokens : undefined,
  })
  if (decision.action === 'error' || decision.action === 'refuse') {
    throw new Error(decision.error)
  }
  if (decision.action === 'keep') {
    return { action: 'keep', keys: decision.keys, ...state }
  }

  const next = { ...state, task: withOperatorExtraKeys(state.task, decision.keys) }
  await saveState(next)
  return { action: 'stamp', keys: decision.keys, ...next }
}

if (isMainModule(import.meta.url)) {
  const [featureId, runDir] = process.argv.slice(2)
  if (!featureId || !runDir) {
    console.error('Usage: node applyOperatorExtraKeys.mjs <ISSUE_KEY> <RUN_DIR>')
    process.exit(1)
  }
  applyOperatorExtraKeys({ featureId, runDir }).catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
