import { nowIso, readJson, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { readReuseEvidence } from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'
import { validateContract } from '../contract/validate.mjs'
import { automationPlanPath, contractDigest, contractPath, e2eSuggestionsExtractPath } from '../contract/paths.mjs'
import { renderAutomationPlan } from './renderAutomationPlan.mjs'

function isFrozenApproval(task, digest, reuseDigest) {
  return task.plan_approval?.approved === true
    && task.plan_digest === digest
    && task.plan_reuse_digest === reuseDigest
    && task.plan_approval.digest === digest
    && task.plan_approval.reuse_digest === reuseDigest
}

function withApproval(task, digest, reuseDigest) {
  return {
    ...task,
    plan_digest: digest,
    plan_reuse_digest: reuseDigest,
    plan_approval: {
      approved: true,
      digest,
      reuse_digest: reuseDigest,
      approved_at: nowIso(),
    },
  }
}

function withHaltDigest(task, digest, reuseDigest) {
  return {
    ...task,
    plan_digest: digest,
    plan_reuse_digest: reuseDigest,
    plan_approval: null,
  }
}

async function loadSkips(runDir) {
  const extract = await readJson(e2eSuggestionsExtractPath(runDir), null)
  return Array.isArray(extract?.skips) ? extract.skips : []
}

async function loadOrWritePlan({ runDir, contract, reuseEvidence, task, parsed }) {
  const path = automationPlanPath(runDir)
  const markdown = renderAutomationPlan({
    contract, reuseEvidence, task, parsed, skips: await loadSkips(runDir),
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
  const reuse = await readReuseEvidence({ runDir, contract: validated.value })
  if (!reuse.ok) {
    return {
      status: 'invalid',
      errors: reuse.errors,
      task: { ...task, plan_approval: null },
    }
  }
  const reuseDigest = reuse.digest
  const planMarkdown = await loadOrWritePlan({
    runDir, contract: validated.value, reuseEvidence: reuse.evidence, task, parsed,
  })
  if (parsed.planFeedback) {
    return {
      status: 'halt',
      task: withHaltDigest(task, digest, reuseDigest),
      digest,
      reuseDigest,
      planMarkdown,
    }
  }
  if (isFrozenApproval(task, digest, reuseDigest)) {
    return { status: 'frozen', task, digest, reuseDigest, planMarkdown }
  }
  if (
    parsed.approvePlan
    && digest === task.plan_digest
    && reuseDigest === task.plan_reuse_digest
  ) {
    return {
      status: 'approved',
      task: withApproval(task, digest, reuseDigest),
      digest,
      reuseDigest,
      planMarkdown,
    }
  }
  return {
    status: 'halt',
    task: withHaltDigest(task, digest, reuseDigest),
    digest,
    reuseDigest,
    planMarkdown,
  }
}
