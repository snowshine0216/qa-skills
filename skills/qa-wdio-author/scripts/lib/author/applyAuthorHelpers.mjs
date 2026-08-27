// I/O: mechanical config + optional binding module. Never writes spec bodies.
import { updateConfigXml } from './updateConfigXml.mjs'
import { writeBindingModule } from './writeBindingModule.mjs'

export async function applyAuthorHelpers({ worktreePath, runDir, contract } = {}) {
  const config = await updateConfigXml({ worktreePath, contract })
  const binding = await writeBindingModule({ worktreePath, runDir, contract })
  return { config, binding }
}
