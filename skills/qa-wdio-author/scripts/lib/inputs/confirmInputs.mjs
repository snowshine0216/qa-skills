import { readFile } from 'node:fs/promises'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { latestQaPlanHint } from './latestQaPlanHint.mjs'
import { missingInputFields } from './missingFields.mjs'
import { privilegeHideRequiresIneligibleUser } from './privilegeHide.mjs'
import { qaPlanPathErrors } from './qaPlanPath.mjs'

const present = (value) => String(value ?? '').trim()

const envIncoming = (parsed) => (parsed.envProvided ? { env: parsed.env } : {})

async function stampQaPlan(task, parsed) {
  if (!present(parsed.qaPlan)) return { task, qaPlanErrors: [] }
  if (present(task.qa_plan)) applyFirstWins(task, { qa_plan: present(parsed.qaPlan) })
  const qaPlanErrors = await qaPlanPathErrors(parsed.qaPlan)
  if (qaPlanErrors.length > 0) return { task, qaPlanErrors }
  return {
    task: applyFirstWins(task, { qa_plan: present(parsed.qaPlan) }),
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

function stampUsers(task, parsed, requireIneligibleUser) {
  const withAutomation = present(parsed.automationUser)
    ? applyFirstWins(task, { automation_user: present(parsed.automationUser) })
    : task
  if (!requireIneligibleUser || !present(parsed.ineligibleUser)) return withAutomation
  return applyFirstWins(withAutomation, { ineligible_user: present(parsed.ineligibleUser) })
}

/** Merge CLI + task, path-check, detect privilege-hide, first-wins, packed missing. */
export async function confirmInputs({ task, parsed, mainRoot, feature } = {}) {
  const afterEnv = applyFirstWins(task, envIncoming(parsed))
  const { task: afterPlan, qaPlanErrors } = await stampQaPlan(afterEnv, parsed)
  const requireIneligibleUser = await detectIneligible(afterPlan.qa_plan)
  const next = stampUsers(afterPlan, parsed, requireIneligibleUser)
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
