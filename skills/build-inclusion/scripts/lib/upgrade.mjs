// The `upgrade` verb. Default is to wait for the env's own scheduled upgrade;
// nothing is started without --allow-upgrade (exit 4 prints the plan).
import { readSlot } from './slot.mjs'
import { upgradePlan, redactPassword } from './upgradePlan.mjs'

const GATE = "not started: the default is to wait for the env's scheduled upgrade; re-run with --allow-upgrade to start it now"

function describePlan(plan) {
  if (plan.kind === 'eks') return [`plan: ${plan.command.cmd} ${plan.command.args.join(' ')}`]
  return [`plan: ${plan.request.method} ${plan.request.redactedUrl}`]
}

const scrub = (text, secret) => redactPassword(String(text)).split(secret).join('***')

async function postEnvManage(plan, slot, deps, lines) {
  try {
    const response = await deps.fetchFn(plan.request.url, { method: 'POST', signal: AbortSignal.timeout(60_000) })
    if (response.status !== 202 && !response.ok) {
      return { exitCode: 3, lines: [...lines, `env_manage returned HTTP ${response.status}`] }
    }
    return {
      exitCode: 0,
      lines: [
        ...lines,
        `started: env_manage returned HTTP ${response.status}`,
        `poll: GET ${plan.pollUrl.redacted} (env_pwd = QA_ENV_${slot.name}_SSH_PASS)`,
      ],
    }
  } catch (error) {
    return { exitCode: 3, lines: [...lines, `env_manage request failed: ${scrub(error.message ?? error, slot.sshPass)}`] }
  }
}

function runEks(plan, deps, lines) {
  const result = deps.run(plan.command)
  if (result.status === 0) return { exitCode: 0, lines: [...lines, 'started: apply-jfrog-images finished'] }
  return { exitCode: 3, lines: [...lines, `apply-jfrog-images exited ${result.status}`] }
}

export async function runUpgrade(opts, deps) {
  const { slot, error } = readSlot(deps.config, opts.env)
  if (error) return { exitCode: 1, lines: [error] }
  const plan = upgradePlan({ slot, version: opts.version, branch: opts.branch, scriptPath: deps.scriptPath })
  if (plan.error) return { exitCode: 1, lines: [plan.error] }
  const lines = describePlan(plan)
  if (!opts.allowUpgrade) return { exitCode: 4, lines: [...lines, GATE] }
  return plan.kind === 'eks' ? runEks(plan, deps, lines) : postEnvManage(plan, slot, deps, lines)
}
