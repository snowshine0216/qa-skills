import { applyFirstWins } from '../cli/firstWins.mjs'
import { loadAuthorConfig } from '../cli/loadConfig.mjs'
import { latestQaPlanHint } from './latestQaPlanHint.mjs'
import { missingInputFields } from './missingFields.mjs'
import { privilegeHideRequiresIneligibleUser } from './privilegeHide.mjs'
import { consumeQaRun } from './qaRun.mjs'
import { consumePlanSource } from './planSource.mjs'

const present = value => String(value ?? '').trim()
const envIncoming = parsed => ({
  ...(parsed.envProvided ? { env: parsed.env, env_url: parsed.envUrl } : {}),
  ...(parsed.envUrlProvided ? { env_url: parsed.envUrl } : {}),
})
const roleIncoming = parsed => ({
  ...((parsed.users || []).length ? { users: parsed.users } : {}),
  ...(parsed.passwordEnv && Object.keys(parsed.passwordEnv).length ? { role_env: parsed.passwordEnv } : {}),
})

function stampUsers(task, parsed, requireIneligibleUser, environments) {
  const withAutomation = present(parsed.automationUser)
    ? applyFirstWins(task, { automation_user: present(parsed.automationUser) }, { environments }) : task
  const withRoles = applyFirstWins(withAutomation, roleIncoming(parsed), { environments })
  if (!requireIneligibleUser || !present(parsed.ineligibleUser)) return withRoles
  return applyFirstWins(withRoles, { ineligible_user: present(parsed.ineligibleUser) }, { environments })
}

async function planInput(task, parsed, runDir, environments) {
  // Already analyzed legacy runs keep their approved/authored contracts and inputs.
  if (!task.plan_input && (task.stages?.inputs?.status === 'completed'
    || task.stages?.analyze?.status === 'completed')) {
    return { task: applyFirstWins(task, { qa_plan: parsed.qaPlan }, { environments }), errors: [], text: '' }
  }
  const path = present(parsed.qaPlan) || task.qa_plan
  if (present(task.qa_plan) && present(parsed.qaPlan)) {
    applyFirstWins(task, { qa_plan: parsed.qaPlan }, { environments })
  }
  if (!present(path)) return { task, errors: [], text: '' }
  const source = await consumePlanSource({ task, path, planTextPath: parsed.planText, runDir })
  if (source.errors.length) return { task, ...source }
  return {
    ...source,
    task: { ...applyFirstWins(task, { qa_plan: path }, { environments }), plan_input: source.input },
  }
}

/** Merge confirmed operator fields; plan syntax and optional producer metadata are analyzed later. */
export async function confirmInputs({ task, parsed, mainRoot, feature, runDir } = {}) {
  const { environments } = loadAuthorConfig()
  const afterEnv = applyFirstWins(task, envIncoming(parsed), { environments })
  const lean = parsed.qaRun || task.qa_run
  const source = lean
    ? await consumeQaRun({ task: afterEnv, parsed, feature: feature || parsed.feature, runDir, environments })
    : await planInput(afterEnv, parsed, runDir, environments)
  const planText = source.text ?? source.planText ?? ''
  const requireIneligibleUser = privilegeHideRequiresIneligibleUser(planText)
    || Boolean(task.ineligible_user)
  const users = stampUsers(source.task, parsed, requireIneligibleUser, environments)
  const next = parsed.legacyPlan ? { ...users, legacy_plan: true } : users
  const qaPlanErrors = source.errors || []
  const missing = missingInputFields({
    qaPlan: next.qa_plan || parsed.qaPlan,
    automationUser: next.automation_user || parsed.automationUser,
    ineligibleUser: next.ineligible_user || parsed.ineligibleUser,
  }, { requireIneligibleUser, qaPlanErrors })
  const qaPlanHint = !present(next.qa_plan) && !present(parsed.qaPlan)
    ? await latestQaPlanHint({ mainRoot, feature: feature || parsed.feature }) : ''
  return { task: next, missing, requireIneligibleUser, qaPlanHint, qaPlanErrors }
}
