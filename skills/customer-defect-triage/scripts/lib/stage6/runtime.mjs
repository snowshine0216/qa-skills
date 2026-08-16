import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { runAssignmentReplay } from '../assignment/replay.mjs'
import { replayNotifications } from '../delivery/replay.mjs'
import { writeDeliveryReport } from '../delivery/report.mjs'
import { runTriageServe } from '../http/serve.mjs'
import { runOperatorReview } from '../operator/review.mjs'
import { runOperatorVerify } from '../operator/verify.mjs'
import { failure, required } from '../stage4/options.mjs'
import { buildBrowserManifest } from './browser-manifest.mjs'
import { runStage6Review } from './review.mjs'

export const STAGE6_IMPLEMENTED_COMMANDS = Object.freeze([
  'review-operator-directory', 'verify-operator-directory',
  'replay-assignment-commands', 'replay-notifications',
  'serve', 'write-stage-6-browser-manifest', 'render-stage-6-review',
])

const OPERATOR_DIRECTORY = fileURLToPath(new URL('../../../config/operator-directory.json', import.meta.url))

const wrap = (fn) => (runtime) => async (args) => {
  try {
    const result = await fn(args, runtime)
    return { exitCode: 0, stdout: result?.path ? `${result.path}\n` : '', stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

const handleReplayNotifications = (runtime) => async (args) => {
  try {
    const options = required(args, ['--fixture', '--output-dir'],
      'replay-notifications requires --fixture <path> --output-dir <dir>')
    const [fixture, directory] = await Promise.all([
      runtime.readJson(options['--fixture']),
      runtime.readJson(OPERATOR_DIRECTORY),
    ])
    if (!fixture) throw new Error(`Fixture not found: ${options['--fixture']}`)
    const replayed = await replayNotifications({ fixture, directory })
    const report = await writeDeliveryReport({
      replayed,
      outputDir: options['--output-dir'],
      commit: runtime.currentCommit(),
      tree: runtime.currentTree(),
    })
    if (report.status !== 'green') throw new Error('notification replay is not green')
    return { exitCode: 0, stdout: `${join(options['--output-dir'], 'result.json')}\n`, stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

const handleServe = (runtime) => async (args) => {
  try {
    return await runTriageServe({ args, runtime })
  } catch (error) {
    return failure(error)
  }
}

export const stage6DomainHandlers = (runtime) => ({
  'review-operator-directory': wrap(runOperatorReview)(runtime),
  'verify-operator-directory': wrap(runOperatorVerify)(runtime),
  'replay-assignment-commands': wrap(runAssignmentReplay)(runtime),
  'replay-notifications': handleReplayNotifications(runtime),
  serve: handleServe(runtime),
  'write-stage-6-browser-manifest': wrap(buildBrowserManifest)(runtime),
  'render-stage-6-review': wrap(runStage6Review)(runtime),
})
