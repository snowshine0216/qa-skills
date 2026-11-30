// P4.3: one defect-verify comment a day per key in an auto-mode run. `step <RUN_DIR> comment open` (use 'open')
// and `comment --payload` (use 'post') are refused (exit 2) while today's comment exists, naming its id;
// `step ... comment open --edit <id>` is allowed for one of today's ids (the agent edits it in place).
// A Jira read failure refuses too: it cannot prove there is no comment today. Interactive runs are unchecked
// unless --edit is given. deps: see commentToday.mjs, plus writeJson for writeEditTarget.
import { dirname, join } from 'node:path'
import { parseRunDir } from './runDir.mjs'
import { readRunMode } from './runMode.mjs'
import { collectToday } from './commentToday.mjs'
import { blockedRefusal } from './blockedGuard.mjs'
import { notTestableRefusal } from './notTestableGuard.mjs'

export const EDIT_FILE = 'comment-edit.json'

const describe = (e) => (e instanceof Error ? e.message : String(e))
const refused = (text) => ({ code: 2, stdout: '', stderr: `defect-verify: refused: ${text}\n` })

const hasJira = (deps) => typeof deps?.fetchComments === 'function' && typeof deps?.fetchMyself === 'function'

// The open path needs Jira to prove the day is clear; the post path checks Jira only when it has it.
const todayOf = async (key, runDir, use, deps) => {
  if (use === 'open' && !hasJira(deps)) return { error: `cannot prove no comment today on ${key}: Jira unavailable` }
  try {
    return { today: await collectToday(key, deps, { keyDir: dirname(runDir), jira: hasJira(deps) }) }
  } catch (e) {
    return { error: `cannot prove no comment today on ${key}: ${describe(e)}` }
  }
}

const editRefusal = (key, edit, ids) =>
  ids.includes(edit) ? null : refused(`--edit ${edit} is not one of today's defect-verify comments on ${key} (${ids.join(', ') || 'none'})`)

const existingRefusal = (key, runDir, ids) => {
  if (ids.length === 0) return null
  const id = ids.at(-1)
  return refused(`${key} already has today's defect-verify comment ${id}; edit it in place with: step ${runDir} comment open --edit ${id}`)
}

/** null when the comment may be opened or posted, else the exit-2 refusal. */
export const dailyCommentRefusal = async ({ runDir, use, edit }, deps) => {
  if (edit === undefined && readRunMode(runDir, deps) !== 'auto') return null
  const key = parseRunDir(runDir)?.key
  if (!key) return refused(`${runDir} is not a run folder below output/defect-verify/`)
  const { today, error } = await todayOf(key, runDir, use, deps)
  if (error) return refused(error)
  const ids = today.comments.map((c) => c.commentId)
  return edit === undefined ? existingRefusal(key, runDir, ids) : editRefusal(key, edit, ids)
}

/** step `comment open`: in auto mode an unproven blocked or not-testable verdict, then the daily comment, are refused. */
export const commentOpenRefusal = async (step, deps) => {
  if (step.name !== 'comment' || step.action !== 'open') return null
  const auto = readRunMode(step.runDir, deps) === 'auto'
  const unproven = auto ? blockedRefusal(step.runDir, deps) ?? notTestableRefusal(step.runDir, deps) : null
  if (unproven) return unproven
  return dailyCommentRefusal({ runDir: step.runDir, use: 'open', edit: step.edit ?? undefined }, deps)
}

/** Writes <RUN_DIR>/comment-edit.json { commentId }; '' when written, else the warning text. */
export const writeEditTarget = (runDir, commentId, deps) => {
  try {
    deps.writeJson(join(runDir, EDIT_FILE), { commentId })
    return ''
  } catch (e) {
    return `defect-verify warning: ${EDIT_FILE} not written: ${describe(e)}\n`
  }
}
