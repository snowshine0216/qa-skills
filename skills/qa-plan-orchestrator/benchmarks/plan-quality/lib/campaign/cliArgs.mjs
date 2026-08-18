const COMMANDS = new Set(['prepare', 'verify', 'run', 'resume', 'evaluate', 'report', 'bind', 'operator-close'])
const IDENTITY_FLAGS = Object.freeze(['case', 'lane', 'trial', 'attempt'])
const ALLOWED_FLAGS = new Set(['campaign', 'case', 'lane', 'trial', 'attempt', 'inputs-only', 'exact-only', 'operator-decision-receipt', 'parent-receipt', 'capture-request', 'capture-authorization', 'execution-gate-assignments-file'])
const REPLAY_EXTRAS = Object.freeze(['inputsOnly', 'exactOnly', 'parent-receipt', 'operator-decision-receipt', 'execution-gate-assignments-file'])

const failure = message => { throw new Error(`CAMPAIGN_ARGS: ${message}`) }
const readFlags = argv => argv.slice(1).reduce((flags, token, index, tokens) => {
  if (!token.startsWith('--')) return flags
  const key = token.slice(2)
  if (!ALLOWED_FLAGS.has(key)) failure(`unknown flag --${key}`)
  if (key === 'inputs-only') return { ...flags, inputsOnly: true }
  if (key === 'exact-only') return { ...flags, exactOnly: true }
  const value = tokens[index + 1]
  if (!value || value.startsWith('--') || flags[key]) failure(`invalid or duplicate --${key}`)
  return { ...flags, [key]: value }
}, {})
const positive = (value, name) => {
  if (!/^\d+$/.test(value ?? '') || Number(value) < 1) failure(`--${name} must be a positive integer`)
  return Number(value)
}
const requiredIdentity = (flags, campaign) => {
  if (IDENTITY_FLAGS.some(flag => !flags[flag])) failure('explicit --case, --lane, --trial, and --attempt are required')
  if (!campaign.cases.includes(flags.case)) failure(`unknown case ${flags.case}`)
  if (!campaign.lanes.includes(flags.lane)) failure(`unknown lane ${flags.lane}`)
  const trial = positive(flags.trial, 'trial')
  const limit = campaign.laneMaxTrialCount?.(flags.lane) ?? campaign.laneTrialCount?.(flags.lane)
  if (limit && trial > limit) failure(`--trial exceeds configured count for ${flags.lane}`)
  return Object.freeze({ case_id: flags.case, lane: flags.lane, trial, attempt: positive(flags.attempt, 'attempt') })
}

const requiredTrialIdentity = (flags, campaign) => {
  if (!flags.case || !flags.lane || !flags.trial) failure('explicit --case, --lane, and --trial are required')
  if (!campaign.cases.includes(flags.case)) failure(`unknown case ${flags.case}`)
  if (!campaign.lanes.includes(flags.lane)) failure(`unknown lane ${flags.lane}`)
  const trial = positive(flags.trial, 'trial')
  const limit = campaign.laneMaxTrialCount?.(flags.lane) ?? campaign.laneTrialCount?.(flags.lane)
  if (limit && trial > limit) failure(`--trial exceeds configured count for ${flags.lane}`)
  return Object.freeze({ case_id: flags.case, lane: flags.lane, trial })
}

const refuseReplayExtras = (flags, command) => {
  if (REPLAY_EXTRAS.some(key => flags[key])) failure(`extra flags are not valid for ${command}`)
}

export const parseCampaignArgs = (argv, campaign) => {
  const [command] = argv
  if (!COMMANDS.has(command)) failure('command must be prepare, verify, run, resume, evaluate, report, bind, or operator-close')
  const flags = readFlags(argv)
  if (flags.campaign !== campaign.id) failure(`--campaign ${campaign.id} is required`)
  const executionGateAssignmentsPath = flags['execution-gate-assignments-file']
  if (executionGateAssignmentsPath && !executionGateAssignmentsPath.startsWith('/')) failure('--execution-gate-assignments-file must be absolute')
  if (executionGateAssignmentsPath && !['run', 'resume'].includes(command)) failure('--execution-gate-assignments-file is valid only for run or resume')
  const captureRequestPath = flags['capture-request']
  const captureAuthorizationPath = flags['capture-authorization']
  const casePreparation = command === 'prepare' && flags.case
  if (casePreparation) {
    if (!campaign.cases.includes(flags.case)) failure(`unknown case ${flags.case}`)
    if (!captureRequestPath || !captureAuthorizationPath) failure('case prepare requires --capture-request and --capture-authorization')
    if (!captureRequestPath.startsWith('/') || !captureAuthorizationPath.startsWith('/')) failure('case preparation request and authorization paths must be absolute')
    if (IDENTITY_FLAGS.slice(1).some(flag => flags[flag])) failure('case prepare accepts no lane, trial, or attempt identity')
    return Object.freeze({ command, campaign: campaign.id, caseId: flags.case, captureRequestPath, captureAuthorizationPath, inputsOnly: false, exactOnly: false })
  }
  if ((captureRequestPath || captureAuthorizationPath) && command !== 'prepare') failure('capture request flags are valid only for prepare')
  if (command === 'prepare' && (captureRequestPath || captureAuthorizationPath)) failure('case prepare requires --case, --capture-request and --capture-authorization')
  if (command === 'bind') {
    refuseReplayExtras(flags, command)
    return Object.freeze({ command, campaign: campaign.id, identity: requiredIdentity(flags, campaign) })
  }
  if (command === 'operator-close') {
    refuseReplayExtras(flags, command)
    if (flags.attempt) failure('--attempt is not valid for operator-close')
    return Object.freeze({ command, campaign: campaign.id, identity: requiredTrialIdentity(flags, campaign) })
  }
  const hasTrialFlags = IDENTITY_FLAGS.slice(1).some(flag => flags[flag])
  const caseScoped = ['verify', 'report'].includes(command) && flags.case && !hasTrialFlags && !flags.inputsOnly
  if (caseScoped) {
    if (!campaign.cases.includes(flags.case)) failure(`unknown case ${flags.case}`)
    return Object.freeze({ command, campaign: campaign.id, caseId: flags.case, inputsOnly: false, exactOnly: false })
  }
  const trialScoped = ['run', 'resume', 'evaluate'].includes(command) || (command === 'verify' && !flags.inputsOnly && hasTrialFlags)
  if (!trialScoped) return Object.freeze({ command, campaign: campaign.id, inputsOnly: Boolean(flags.inputsOnly), exactOnly: false })
  if (flags.exactOnly && command !== 'evaluate') failure('--exact-only is valid only for evaluate')
  const parentReceiptPath = flags['parent-receipt']
  if (parentReceiptPath && !parentReceiptPath.startsWith('/')) failure('--parent-receipt must be absolute')
  if (parentReceiptPath && !['run', 'resume'].includes(command)) failure('--parent-receipt is valid only for run or resume')
  return Object.freeze({ command, campaign: campaign.id, inputsOnly: false, exactOnly: Boolean(flags.exactOnly), operatorDecisionReceipt: flags['operator-decision-receipt'], parentReceiptPath, executionGateAssignmentsPath, identity: requiredIdentity(flags, campaign) })
}
