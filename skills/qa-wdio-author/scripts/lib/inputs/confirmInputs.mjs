import { readFile } from 'node:fs/promises'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { loadAuthorConfig } from '../cli/loadConfig.mjs'
import { e2eSuggestionsExtractPath } from '../contract/paths.mjs'
import { consumeE2eSuggestions } from './e2eSuggestions.mjs'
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

async function readPlanText(qaPlanPath) {
  if (!present(qaPlanPath)) return ''
  try {
    return await readFile(qaPlanPath, 'utf8')
  } catch {
    return ''
  }
}

async function consumeStampedPlan({ qaPlanPath, qaPlanErrors, runDir, planText }) {
  if (qaPlanErrors.length > 0 || !present(qaPlanPath)) return []
  const consumed = consumeE2eSuggestions(planText)
  if (consumed.ok && runDir) {
    await writeJsonAtomic(e2eSuggestionsExtractPath(runDir), consumed.extract)
  }
  return consumed.missing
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
export async function confirmInputs({ task, parsed, mainRoot, feature, runDir } = {}) {
  const { environments } = loadAuthorConfig()
  const afterEnv = applyFirstWins(task, envIncoming(parsed), { environments })
  const { task: afterPlan, qaPlanErrors } = await stampQaPlan(afterEnv, parsed, environments)
  const planText = await readPlanText(afterPlan.qa_plan)
  const requireIneligibleUser = present(afterPlan.qa_plan)
    ? privilegeHideRequiresIneligibleUser(planText)
    : false
  const next = stampUsers(afterPlan, parsed, requireIneligibleUser, environments)
  const e2eMissing = await consumeStampedPlan({
    qaPlanPath: next.qa_plan,
    qaPlanErrors,
    runDir,
    planText,
  })
  const missing = [
    ...missingInputFields(
      {
        qaPlan: next.qa_plan || parsed.qaPlan,
        automationUser: next.automation_user || parsed.automationUser,
        ineligibleUser: next.ineligible_user || parsed.ineligibleUser,
      },
      { requireIneligibleUser, qaPlanErrors },
    ),
    ...e2eMissing,
  ]
  const qaPlanHint = !present(next.qa_plan) && !present(parsed.qaPlan)
    ? await latestQaPlanHint({ mainRoot, feature: feature || parsed.feature })
    : ''
  return { task: next, missing, requireIneligibleUser, qaPlanHint, qaPlanErrors }
}
