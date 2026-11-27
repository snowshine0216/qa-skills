// Stage 2 cost metrics per skill (SPEC-stage-2-receipts §5.1, METRICS-CATALOG §3 "Cost"). Pure.
// Every skill key is adopted (SPEC D6, T37): its cost and time read task-metric rows through its
// TASK_SOURCES descriptor (taskCostMetrics.mjs), never a session. Success is never re-derived: each metric
// reads the success metric's own hits. `costMetrics(base)` takes the Stage 1 metric functions explicitly,
// so there is no import cycle.
import { COST_SKILLS } from './costSkills.mjs'
import { TASK_SOURCES } from './taskCost.mjs'
import { taskSkillMetrics } from './taskCostMetrics.mjs'

const skillMetrics = (base, skill) => Object.entries(taskSkillMetrics(base, skill, TASK_SOURCES[skill.key]))

export const costMetrics = (base) => Object.freeze(Object.fromEntries(COST_SKILLS.flatMap((skill) => skillMetrics(base, skill))))
