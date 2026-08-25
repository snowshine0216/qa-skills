import { access, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const planPathFor = (mainRoot, feature, runId) => (
  join(mainRoot, 'output', 'qa-plan-orchestrator', feature, 'runs', runId, 'qa_plan_final.md')
)

const listRunIds = async (runsDir) => {
  try {
    const entries = await readdir(runsDir, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  } catch {
    return []
  }
}

const fileExists = async (path) => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

/** I/O: latest QPO qa_plan_final.md for FEATURE. Hint only — never a default. */
export async function latestQaPlanHint({ mainRoot, feature } = {}) {
  const root = String(mainRoot ?? '').trim()
  const key = String(feature ?? '').trim()
  if (!root || !key) return ''
  const runIds = await listRunIds(join(root, 'output', 'qa-plan-orchestrator', key, 'runs'))
  for (let index = runIds.length - 1; index >= 0; index -= 1) {
    const planPath = planPathFor(root, key, runIds[index])
    if (await fileExists(planPath)) return planPath
  }
  return ''
}
