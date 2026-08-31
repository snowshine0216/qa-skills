import { nowIso, readJson, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { validateContract } from '../contract/validate.mjs'
import { automationPlanPath, contractDigest, contractPath, e2eSuggestionsExtractPath } from '../contract/paths.mjs'
import { renderAutomationPlan } from './renderAutomationPlan.mjs'

function isFrozenApproval(task, digest) {
  return task.plan_approval?.approved === true && task.plan_approval.digest === digest
}

function withApproval(task, digest) {
  return {
    ...task,
    plan_digest: task.plan_digest,
    plan_approval: { approved: true, digest, approved_at: nowIso() },
  }
}

function withHaltDigest(task, digest) {
  return { ...task, plan_digest: digest, plan_approval: null }
}

async function loadSkips(runDir) {
  const extract = await readJson(e2eSuggestionsExtractPath(runDir), null)
  return Array.isArray(extract?.skips) ? extract.skips : []
}

async function loadOrWritePlan({ runDir, contract, task, parsed }) {
  const path = automationPlanPath(runDir)
  const markdown = renderAutomationPlan({
    contract, task, parsed, skips: await loadSkips(runDir),
  })
  await writeFileAtomic(path, markdown)
  return markdown
}

async function loadContract(runDir) {
  const json = await readJson(contractPath(runDir), null)
  if (json == null) throw new Error('automation contract is required')
  return json
}

/** Load the contract, rewrite the plan projection, freeze/approve/halt by contract digest. */
export async function confirmPlan({ runDir, parsed = {}, task = {} } = {}) {
  const json = await loadContract(runDir)
  const validated = validateContract(json, { feature: parsed.feature })
  if (!validated.ok) return { status: 'invalid', errors: validated.errors, task }
  const digest = contractDigest(validated.value)
  const planMarkdown = await loadOrWritePlan({
    runDir, contract: validated.value, task, parsed,
  })
  if (parsed.planFeedback) {
    return { status: 'halt', task: withHaltDigest(task, digest), digest, planMarkdown }
  }
  if (isFrozenApproval(task, digest)) {
    return { status: 'frozen', task, digest, planMarkdown }
  }
  if (parsed.approvePlan && digest === task.plan_digest) {
    return { status: 'approved', task: withApproval(task, digest), digest, planMarkdown }
  }
  return { status: 'halt', task: withHaltDigest(task, digest), digest, planMarkdown }
}
