// The `upgrade` verb. Default is to wait for the env's own scheduled upgrade;
// nothing is started without --allow-upgrade (exit 4 prints the plan).
import { readSlot } from './slot.mjs'
import { upgradePlan, redactPassword } from './upgradePlan.mjs'
import { branchFromImages } from './branch.mjs'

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

// k3s always names a branch; EKS only when it upgrades to the latest build.
const needsBranch = (slot, version) => slot.kind !== 'eks' || version === 'latest'

function envBranch(slot, deps) {
  const ask = (why) => ({ error: `cannot tell which branch env ${slot.name} runs (${why}); pass --branch` })
  try {
    const branch = branchFromImages(deps.readSlotImages(slot).images)
    return branch ? { branch } : ask('no image tag names a branch')
  } catch (error) {
    return ask(String(error.message ?? error))
  }
}

// Without --branch the upgrade stays on the branch the env already runs.
function branchFor(opts, slot, deps) {
  if (opts.branch || !needsBranch(slot, opts.version)) return { branch: opts.branch, notes: [] }
  const found = envBranch(slot, deps)
  return found.error ? found : { branch: found.branch, notes: [`branch: ${found.branch} (from the env image tags)`] }
}

export async function runUpgrade(opts, deps) {
  const { slot, error } = readSlot(deps.config, opts.env)
  if (error) return { exitCode: 1, lines: [error] }
  const branch = branchFor(opts, slot, deps)
  if (branch.error) return { exitCode: 1, lines: [scrub(branch.error, slot.sshPass ?? '\u0000')] }
  const plan = upgradePlan({ slot, version: opts.version, branch: branch.branch, scriptPath: deps.scriptPath })
  if (plan.error) return { exitCode: 1, lines: [plan.error] }
  const lines = [...describePlan(plan), ...branch.notes]
  if (!opts.allowUpgrade) return { exitCode: 4, lines: [...lines, GATE] }
  return plan.kind === 'eks' ? runEks(plan, deps, lines) : postEnvManage(plan, slot, deps, lines)
}
