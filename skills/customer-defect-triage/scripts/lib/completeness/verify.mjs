import { join } from 'node:path'
import { required } from '../stage4/options.mjs'
import { loadJson, writeJson } from '../stage4/persist.mjs'
import { gateResult } from '../stage4/result.mjs'
import { replayFaultMatrix } from './replay.mjs'

const SCHEMA = 'customer-defect-triage/completeness-verification/v1'

const residualOf = (replayed) => replayed.incompleteProjectionPublishCount
  + replayed.notificationBeforeCompletenessCount
  + replayed.lastKnownGoodReplacementCount
  + replayed.incompleteHeadlineInclusionCount

export const runVerifyCompletenessOrder = async (args, runtime) => {
  const options = required(args, ['--fixture', '--output-dir'],
    'verify-completeness-order requires --fixture <path> --output-dir <dir>')
  const fixture = await loadJson(runtime, options['--fixture'], 'Completeness fixture')
  const replayed = await replayFaultMatrix(fixture)
  const residual = residualOf(replayed)
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(), SCHEMA, {
      incompleteProjectionPublishCount: replayed.incompleteProjectionPublishCount,
      notificationBeforeCompletenessCount: replayed.notificationBeforeCompletenessCount,
      lastKnownGoodReplacementCount: replayed.lastKnownGoodReplacementCount,
      incompleteHeadlineInclusionCount: replayed.incompleteHeadlineInclusionCount,
      status: residual === 0 ? 'green' : 'red',
      residualFindingCount: residual,
      metrics: { caseCount: replayed.caseCount },
    },
  )
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, document)
  if (document.status !== 'green') throw new Error('completeness verification is not green')
  return { path, document }
}
