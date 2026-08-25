import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, nowIso, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { ENV_URLS } from '../cli/envMap.mjs'
import { privilegeHideRequiresIneligibleUser } from '../inputs/privilegeHide.mjs'
import { planDigest } from './planDigest.mjs'
import { renderAutomationPlan } from './renderAutomationPlan.mjs'

export const AUTOMATION_PLAN_FILENAME = 'automation_plan.md'

const present = (value) => String(value ?? '').trim()

export function automationPlanPath(runDir) {
  return join(runDir, AUTOMATION_PLAN_FILENAME)
}

async function readQaPlanText(qaPlanPath) {
  if (!present(qaPlanPath)) return null
  try {
    return await readFile(qaPlanPath, 'utf8')
  } catch {
    return null
  }
}

export async function requireIneligibleUserForPlan(task = {}) {
  const text = await readQaPlanText(task.qa_plan)
  if (text == null) return Boolean(task.ineligible_user)
  return privilegeHideRequiresIneligibleUser(text)
}

async function readBindMap(runDir) {
  return JSON.parse(await readFile(join(runDir, 'bind_map.json'), 'utf8'))
}

function planRenderInput({ parsed, task, bindMap, requireIneligibleUser }) {
  return {
    feature: parsed.feature,
    env: task.env,
    envUrl: task.env_url || ENV_URLS[task.env],
    automationUser: task.automation_user,
    ineligibleUser: task.ineligible_user,
    requireIneligibleUser,
    bindMap,
  }
}

async function loadOrWritePlan(input) {
  const path = automationPlanPath(input.runDir)
  if (await fileExists(path)) return readFile(path, 'utf8')
  const markdown = renderAutomationPlan(planRenderInput(input))
  await writeFileAtomic(path, markdown)
  return markdown
}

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

/** Load or write automation_plan.md; freeze, approve, or halt by digest. Never overwrite. */
export async function confirmPlan({ runDir, parsed = {}, task = {} } = {}) {
  const bindMap = await readBindMap(runDir)
  const requireIneligibleUser = await requireIneligibleUserForPlan(task)
  const planMarkdown = await loadOrWritePlan({
    runDir, parsed, task, bindMap, requireIneligibleUser,
  })
  const digest = planDigest(planMarkdown)
  if (isFrozenApproval(task, digest)) {
    return { status: 'frozen', task, digest, planMarkdown }
  }
  if (parsed.approvePlan && digest === task.plan_digest) {
    return { status: 'approved', task: withApproval(task, digest), digest, planMarkdown }
  }
  return { status: 'halt', task: withHaltDigest(task, digest), digest, planMarkdown }
}
