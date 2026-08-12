import { join } from 'node:path'

const safe = value => typeof value === 'string' && value.length > 0 && !/[\\/]/.test(value) && !['.', '..'].includes(value)
const attemptSegment = ({ case_id: caseId, lane, trial, attempt } = {}) => {
  if (!safe(caseId) || !safe(lane) || !Number.isInteger(trial) || trial < 1 || !Number.isInteger(attempt) || attempt < 1) throw new Error('CAMPAIGN_PATHS: complete segment-safe identity is required')
  return join(caseId, lane, `trial-${trial}`, `attempt-${attempt}`)
}

export const campaignPaths = (root, identity) => {
  const segment = attemptSegment(identity)
  const trial = join(root, 'trials', segment)
  const qpo = join(trial, 'qpo')
  return Object.freeze({
    root, events: join(root, 'events.jsonl'), projection: join(root, 'campaign-state.json'), lease: join(root, 'leases', `${segment.replaceAll('/', '--')}.json`),
    workspace: join(root, 'workspaces', segment), trial, qpo, qpoRunReport: join(qpo, 'run_report.json'), semantic: join(root, 'semantic-judges', segment), reconciliation: join(root, 'reconciliation', `${segment}.json`),
  })
}
