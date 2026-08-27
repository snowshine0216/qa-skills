import { readFile } from 'node:fs/promises'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { loadAuthorConfig } from '../cli/loadConfig.mjs'
import { latestQaPlanHint } from './latestQaPlanHint.mjs'
import { missingInputFields } from './missingFields.mjs'
import { privilegeHideRequiresIneligibleUser } from './privilegeHide.mjs'
import { qaPlanPathErrors } from './qaPlanPath.mjs'

const present = (value) => String(value ?? '').trim()

const envIncoming = (parsed) => ({
  ...(parsed.envProvided ? { env: parsed.env, env_url: parsed.envUrl } : {}),
  ...(parsed.envUrlProvided ? { env_url: parsed.envUrl } : {}),
})

const roleIncoming = (parsed) => ({
  ...((parsed.users || []).length ? { users: parsed.users } : {}),
  ...(parsed.passwordEnv && Object.keys(parsed.passwordEnv).length
    ? { role_env: parsed.passwordEnv }
    : {}),
})

async function stampQaPlan(task, parsed, environments) {
  if (!present(parsed.qaPlan)) return { task, qaPlanErrors: [] }
  if (present(task.qa_plan)) applyFirstWins(task, { qa_plan: present(parsed.qaPlan) }, { environments })
  const qaPlanErrors = await qaPlanPathErrors(parsed.qaPlan)
  if (qaPlanErrors.length > 0) return { task, qaPlanErrors }
  return {
    task: applyFirstWins(task, { qa_plan: present(parsed.qaPlan) }, { environments }),
    qaPlanErrors: [],
  }
}

async function detectIneligible(qaPlanPath) {
  if (!present(qaPlanPath)) return false
  try {
    return privilegeHideRequiresIneligibleUser(await readFile(qaPlanPath, 'utf8'))
  } catch {
    return false
  }
}

function stampUsers(task, parsed, requireIneligibleUser, environments) {
  const withAutomation = present(parsed.automationUser)
    ? applyFirstWins(task, { automation_user: present(parsed.automationUser) }, { environments })
    : task
  const incoming = roleIncoming(parsed)
  const withRoles = Object.keys(incoming).length
    ? applyFirstWins(withAutomation, incoming, { environments })
    : withAutomation
  if (!requireIneligibleUser || !present(parsed.ineligibleUser)) return withRoles
  return applyFirstWins(withRoles, { ineligible_user: present(parsed.ineligibleUser) }, { environments })
}

/** Merge CLI + task, path-check, detect privilege-hide, first-wins, packed missing. */
export async function confirmInputs({ task, parsed, mainRoot, feature } = {}) {
  const { environments } = loadAuthorConfig()
  const afterEnv = applyFirstWins(task, envIncoming(parsed), { environments })
  const { task: afterPlan, qaPlanErrors } = await stampQaPlan(afterEnv, parsed, environments)
  const requireIneligibleUser = await detectIneligible(afterPlan.qa_plan)
  const next = stampUsers(afterPlan, parsed, requireIneligibleUser, environments)
  const missing = missingInputFields(
    {
      qaPlan: next.qa_plan || parsed.qaPlan,
      automationUser: next.automation_user || parsed.automationUser,
      ineligibleUser: next.ineligible_user || parsed.ineligibleUser,
    },
    { requireIneligibleUser, qaPlanErrors },
  )
  const qaPlanHint = !present(next.qa_plan) && !present(parsed.qaPlan)
    ? await latestQaPlanHint({ mainRoot, feature: feature || parsed.feature })
    : ''
  return { task: next, missing, requireIneligibleUser, qaPlanHint, qaPlanErrors }
}
