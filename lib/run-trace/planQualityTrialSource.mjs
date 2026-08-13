import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { provenanceFingerprint } from './digest.mjs'
import { isSafeSegment } from './layout.mjs'
import {
  planQualityAttemptKey,
  planQualityDashboardKey,
  planQualityDiagnosticKey,
  samePlanQualityIdentity,
} from './planQualityTrialIdentity.mjs'

export { planQualityDashboardKey } from './planQualityTrialIdentity.mjs'
const SKILL = 'qa-plan-orchestrator'
const SOURCE_KIND = 'plan-quality-trial'
const MODULE_REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const TRIAL = /^trial-(\d+)$/
const ATTEMPT = /^attempt-(\d+)$/
const readRegularJson = path => {
  const info = lstatSync(path)
  if (!info.isFile() || info.isSymbolicLink()) throw new Error(`${path} is not a regular file`)
  return { value: JSON.parse(readFileSync(path, 'utf8')), bytes: info.size }
}
const directories = path => readdirSync(path, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.isSymbolicLink() && isSafeSegment(entry.name))
  .map(entry => entry.name)
  .sort()

const directoriesOrEmpty = path => {
  try { return directories(path) } catch (error) { return error.code === 'ENOENT' ? [] : (() => { throw error })() }
}
const numberedDirectories = (path, pattern) => directoriesOrEmpty(path)
  .map(name => ({ name, raw: name.match(pattern)?.[1] }))
  .map(entry => ({ name: entry.name, number: Number(entry.raw), canonical: String(Number(entry.raw)) === entry.raw }))
  .filter(entry => Number.isInteger(entry.number) && entry.number > 0 && entry.canonical)

const campaignConfigPath = (mainRoot, campaign) => join(
  mainRoot,
  'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns',
  campaign,
  'campaign.json',
)

const readCampaign = (mainRoot, campaignRoot, campaign) => {
  const config = readRegularJson(campaignConfigPath(mainRoot, campaign)).value
  const lock = readRegularJson(join(campaignRoot, 'inputs.lock.json')).value
  const projection = readRegularJson(join(campaignRoot, 'campaign-state.json')).value
  if (config?.campaign_id !== campaign || config?.output_root !== `output/plan-quality/${campaign}`) {
    throw new Error('campaign configuration identity mismatch')
  }
  if (lock?.campaign_id !== campaign || lock?.schema_version !== 2) {
    throw new Error('campaign input lock identity mismatch')
  }
  return { config, lock, projection }
}

const sameCoordinate = (row, identity) => ['case_id', 'lane', 'trial', 'attempt'].every(key => row?.[key] === identity[key])
const reportingRole = (config, identity) => {
  if ((config.canaries ?? []).some(row => sameCoordinate(row, identity))) return 'canary'
  if ((config.historical_canaries ?? []).some(row => sameCoordinate(row, identity))) return 'historical_canary'
  return 'measured'
}
const canonicalStatus = role => role === 'measured' ? 'not_yet_scored' : 'unscored_canary'

const readReport = qpoRunDir => {
  try { return readRegularJson(join(qpoRunDir, 'run_report.json')) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

const validateAttempt = ({ config, lock, projection, identity, attemptRoot }) => {
  if (!config.cases?.includes(identity.case_id) || !Object.hasOwn(config.lanes ?? {}, identity.lane)) {
    throw new Error('attempt is outside the configured campaign cohort')
  }
  if (!Number.isInteger(config.lanes[identity.lane].trials_required) || identity.trial > config.lanes[identity.lane].trials_required) throw new Error('attempt exceeds the configured trial bound')
  if (!lock.cases?.[identity.case_id]?.lanes?.[identity.lane]) throw new Error('attempt is outside the input lock')
  const qpoPath = join(attemptRoot, 'qpo')
  const qpoInfo = lstatSync(qpoPath)
  if (!qpoInfo.isDirectory() || qpoInfo.isSymbolicLink()) throw new Error('QPO directory is aliased or not a directory')
  const qpoRunDir = realpathSync(qpoPath)
  const state = projection.attempts?.[planQualityAttemptKey(identity)]
  const workspace = readRegularJson(join(attemptRoot, 'workspace.json')).value
  const run = readRegularJson(join(qpoRunDir, 'run.json')).value
  const task = readRegularJson(join(qpoRunDir, 'task.json')).value
  if (!samePlanQualityIdentity(state?.identity, identity) || state?.qpo_run_id !== qpoRunDir) throw new Error('campaign state identity mismatch')
  if (!samePlanQualityIdentity(workspace?.identity, identity) || workspace?.qpo_run_id !== qpoRunDir) throw new Error('workspace QPO binding mismatch')
  if (!run?.run_key || run.run_key !== task?.run_key || task?.feature_id !== identity.case_id) throw new Error('QPO run identity mismatch')
  if (![run, task].every(value => value?.frozen_evidence?.lane === identity.lane && value.frozen_evidence.trial === identity.trial)) {
    throw new Error('QPO frozen-evidence identity mismatch')
  }
  return { qpoRunDir, state, run, report: readReport(qpoRunDir) }
}

const indexRow = ({ identity, role, qpoRunDir, state, run, report }) => ({
  skill: SKILL,
  feature: identity.case_id,
  run_id: planQualityDashboardKey(identity),
  run_dir: qpoRunDir,
  run_key: run.run_key,
  status: state.status ?? state.stage ?? null,
  started_at: run.started_at ?? null,
  finalized_at: run.finalized_at ?? null,
  last_activity_at: run.updated_at ?? null,
  provenance_readable: true,
  provenance_read_failure: null,
  version: run.version_at_start ?? null,
  version_drifted: run.version_drifted === true,
  fingerprint: provenanceFingerprint({ version: run.version_at_start, gitSha: run.git_sha, flags: run.flags }),
  feature_type: run.feature_type ?? null,
  indexed: report !== null,
  index_reason: report ? null : 'attempt-local run report is absent; dashboard detail will regenerate it in memory',
  durable_bytes: report?.bytes ?? null,
  gate_verdict: report?.value?.completeness?.verdict ?? null,
  gate_violations: Array.isArray(report?.value?.completeness?.violations) ? report.value.completeness.violations.length : null,
  metrics: report?.value?.metrics ?? null,
  source_kind: SOURCE_KIND,
  dashboard_key: planQualityDashboardKey(identity),
  campaign: identity.campaign,
  lane: identity.lane,
  trial: identity.trial,
  attempt: identity.attempt,
  reporting_role: role,
  canonical_status: canonicalStatus(role),
  terminal: state.terminal === true,
  scored: false,
  read_only: true,
})

const entryFor = ({ identity, role, qpoRunDir, state, run, report }) => {
  const dashboardKey = planQualityDashboardKey(identity)
  const trialIdentity = {
    ...identity,
    reporting_role: role,
    canonical_status: canonicalStatus(role),
    terminal: state.terminal === true,
    scored: false,
  }
  return Object.freeze({
    sourceKind: SOURCE_KIND,
    dashboardKey,
    runDir: qpoRunDir,
    identity: Object.freeze(trialIdentity),
    readOnly: true,
    indexRow: Object.freeze(indexRow({ identity, role, qpoRunDir, state, run, report })),
  })
}

const campaignEntries = ({ mainRoot, repositoryRoot, campaign }) => {
  const campaignRoot = join(mainRoot, 'output/plan-quality', campaign)
  const contract = readCampaign(repositoryRoot, campaignRoot, campaign)
  const attempts = directoriesOrEmpty(join(campaignRoot, 'trials')).flatMap(caseId =>
    directoriesOrEmpty(join(campaignRoot, 'trials', caseId)).flatMap(lane =>
      numberedDirectories(join(campaignRoot, 'trials', caseId, lane), TRIAL).flatMap(trial =>
        numberedDirectories(join(campaignRoot, 'trials', caseId, lane, trial.name), ATTEMPT).map(attempt => ({
          identity: { campaign, case_id: caseId, lane, trial: trial.number, attempt: attempt.number },
          attemptRoot: join(campaignRoot, 'trials', caseId, lane, trial.name, attempt.name),
        }))))
  )
  const entries = []
  const errors = []
  for (const candidate of attempts) {
    try {
      const validated = validateAttempt({ ...contract, ...candidate })
      const role = reportingRole(contract.config, candidate.identity)
      entries.push(entryFor({ ...candidate, ...validated, role }))
    } catch (error) {
      errors.push(`${planQualityDiagnosticKey(candidate.identity)} rejected: ${error.message}`)
    }
  }
  return { entries, errors }
}

export function createPlanQualityTrialSource({ repositoryRoot = MODULE_REPOSITORY_ROOT } = {}) {
  const list = ({ mainRoot, skill = null, feature = null }) => {
    if (skill && skill !== SKILL) return { entries: [], errors: [] }
    const root = realpathSync(mainRoot)
    const entries = []
    const errors = []
    const tracked = new Set(directoriesOrEmpty(join(realpathSync(repositoryRoot), 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns')))
    for (const campaign of directoriesOrEmpty(join(root, 'output/plan-quality')).filter(value => tracked.has(value))) {
      try {
        const result = campaignEntries({ mainRoot: root, repositoryRoot: realpathSync(repositoryRoot), campaign })
        entries.push(...result.entries)
        errors.push(...result.errors)
      } catch (error) {
        errors.push(`${campaign} rejected: ${error.message}`)
      }
    }
    return { entries: feature ? entries.filter(entry => entry.identity.case_id === feature) : entries, errors }
  }
  return Object.freeze({
    sourceKind: SOURCE_KIND,
    list,
    resolve(context, { skill, feature, runId } = {}) {
      if (skill !== SKILL || !String(runId ?? '').startsWith('pq-')) return null
      const result = list(context)
      const match = result.entries.find(entry => entry.dashboardKey === runId && entry.identity.case_id === feature)
      if (match) return match
      const rejection = result.errors.find(error => error.startsWith(`${runId} rejected:`))
      if (rejection) throw new Error(`INVALID_RUN_SOURCE: ${rejection}`)
      return null
    },
  })
}
