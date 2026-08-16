import { join } from 'node:path'
import { required } from '../stage4/options.mjs'
import { loadJson, loadText, writeJson } from '../stage4/persist.mjs'
import { gateResult } from '../stage4/result.mjs'
import { replayCrashMatrix } from './replay-matrix.mjs'
import { validateSupervision } from './supervision.mjs'

const SCHEMA = 'customer-defect-triage/operations-verification/v1'

export const runVerifyOperations = async (args, runtime) => {
  const options = required(args, [
    '--fixture', '--jenkins-config', '--launchd-plist', '--output-dir',
  ], 'verify-operations requires --fixture --jenkins-config --launchd-plist --output-dir')
  const [fixture, jenkins, plist] = await Promise.all([
    loadJson(runtime, options['--fixture'], 'Operations fixture'),
    loadText(runtime, options['--jenkins-config'], 'Jenkins config'),
    loadText(runtime, options['--launchd-plist'], 'launchd plist'),
  ])
  const supervision = validateSupervision({ jenkins, plist })
  if (!supervision.hourlyCron || supervision.timezone !== 'Asia/Shanghai' || !supervision.aroundTheClock) {
    throw new Error('Jenkins cron is not hourly 24x7 Asia/Shanghai')
  }
  if (!supervision.serveSupervisionPass || !supervision.bindCheckPass) {
    throw new Error('serve supervision or bind check failed')
  }
  const replayed = await replayCrashMatrix(fixture)
  const residual = replayed.missedHourlyTriggerCount + replayed.duplicateReservationCount
    + replayed.resumeMismatchCount + replayed.cursorLossCount
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(), SCHEMA, {
      missedHourlyTriggerCount: replayed.missedHourlyTriggerCount,
      duplicateReservationCount: replayed.duplicateReservationCount,
      resumeMismatchCount: replayed.resumeMismatchCount,
      cursorLossCount: replayed.cursorLossCount,
      serveSupervisionPass: supervision.serveSupervisionPass,
      bindCheckPass: supervision.bindCheckPass,
      status: residual === 0 ? 'green' : 'red',
      residualFindingCount: residual,
      metrics: {
        caseCount: replayed.caseCount,
        phaseCount: replayed.phaseCount,
      },
    },
  )
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, document)
  return { path, document }
}
