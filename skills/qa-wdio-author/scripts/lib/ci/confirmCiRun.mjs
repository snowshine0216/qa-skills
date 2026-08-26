// I/O: one trigger, follow this POST's queueUrl, poll until terminal, evaluate identity.
import { setTimeout as delay } from 'node:timers/promises'
import { readJson } from '../../../../../lib/json-io.mjs'
import { contractPath } from '../contract/paths.mjs'
import { DEFAULT_POLL_MS } from './ciConstants.mjs'
import { CiError } from './ciError.mjs'
import { ciGreenIdentity } from './ciIdentity.mjs'
import { evaluateCiGreen } from './evaluateCiGreen.mjs'
import { parseJenkinsJson, runJenkins } from './jenkinsCli.mjs'
import { readCiTrigger, writeCiTrigger } from './persistTrigger.mjs'
import { buildTriggerParams } from './triggerParams.mjs'

const present = (value) => String(value ?? '').trim()

async function resolveContract({ contract, runDir }) {
  if (contract) return contract
  if (!runDir) return null
  return readJson(contractPath(runDir), null)
}

export function pollMs(env) {
  const raw = env?.QA_WDIO_CI_POLL_MS
  if (raw == null || String(raw).trim() === '') return DEFAULT_POLL_MS
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : DEFAULT_POLL_MS
}

async function loadOrTrigger({ runDir, task, env, head }) {
  const existing = await readCiTrigger(runDir)
  if (present(existing?.queueUrl)) return existing
  const params = buildTriggerParams({
    branch: head,
    tester: task.automation_user,
    testUrl: task.env_url,
  })
  const spawned = runJenkins(env, [
    'build', '--job', task.ci_job, '--params', JSON.stringify(params),
  ])
  if (spawned.status !== 0) {
    throw new CiError(spawned.stderr || spawned.stdout || 'jenkins build failed')
  }
  const json = parseJenkinsJson(spawned.stdout, 'build')
  if (!present(json.queueUrl)) throw new CiError('build JSON missing queueUrl')
  return writeCiTrigger(runDir, { queueUrl: json.queueUrl, job: json.job || task.ci_job })
}

function resolveBuildNumber(env, trigger) {
  const spawned = runJenkins(env, ['queue-item', '--url', trigger.queueUrl])
  if (spawned.status !== 0) {
    throw new CiError(spawned.stderr || spawned.stdout || 'jenkins queue-item failed')
  }
  const json = parseJenkinsJson(spawned.stdout, 'queue-item')
  if (json.gone === true || json.executable?.number == null) return null
  return json.executable.number
}

async function pollUntilTerminal(env, job, buildNumber, identity) {
  for (;;) {
    const spawned = runJenkins(env, ['status', '--job', job, '--build', String(buildNumber)])
    if (spawned.status !== 0) {
      throw new CiError(spawned.stderr || spawned.stdout || 'jenkins status failed')
    }
    const status = parseJenkinsJson(spawned.stdout, 'status')
    const verdict = evaluateCiGreen(status, identity)
    if (verdict.terminal) return verdict
    const interval = pollMs(env)
    if (interval > 0) await delay(interval)
  }
}

export async function confirmCiRun({ runDir, task, env, contract } = {}) {
  const resolved = await resolveContract({ contract, runDir })
  const identity = ciGreenIdentity(resolved)
  const trigger = await loadOrTrigger({ runDir, task, env, head: resolved?.ci?.head })
  const persisted = trigger.buildNumber
  const buildNumber = persisted == null ? resolveBuildNumber(env, trigger) : persisted
  if (buildNumber == null) {
    return { green: false, reason: 'queue item gone or has no executable', trigger }
  }
  await writeCiTrigger(runDir, { queueUrl: trigger.queueUrl, job: trigger.job, buildNumber })
  const verdict = await pollUntilTerminal(env, trigger.job || task.ci_job, buildNumber, identity)
  return { green: verdict.green, reason: verdict.reason, trigger: { ...trigger, buildNumber } }
}
