// Substitute worktree paths into the committed implementer-task template.
// The substitution is pure; the default template is loaded once from references/.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  WDIO_API_OBJECT_DESCRIPTION,
  WDIO_INFO_WINDOW,
  WDIO_LIST_VIEW,
  WDIO_OBJECTS_JS,
  WDIO_SPEC_ELIGIBLE,
  WDIO_SPEC_PRIVILEGE,
  WDIO_USERS_JS,
} from './paths.mjs'

const TEMPLATE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../references/implementer-task.md',
)

export const IMPLEMENTER_TASK_TEMPLATE = readFileSync(TEMPLATE_PATH, 'utf8')

const TOKEN_PATHS = Object.freeze([
  ['{{WORKTREE}}', null],
  ['{{SPEC_ELIGIBLE}}', WDIO_SPEC_ELIGIBLE],
  ['{{SPEC_PRIVILEGE}}', WDIO_SPEC_PRIVILEGE],
  ['{{OBJECTS_JS}}', WDIO_OBJECTS_JS],
  ['{{USERS_JS}}', WDIO_USERS_JS],
  ['{{API_OBJECT_DESCRIPTION}}', WDIO_API_OBJECT_DESCRIPTION],
  ['{{INFO_WINDOW}}', WDIO_INFO_WINDOW],
  ['{{LIST_VIEW}}', WDIO_LIST_VIEW],
])

const fillToken = (worktreePath, relative) => (
  relative == null ? worktreePath : join(worktreePath, relative)
)

export function fillImplementerTask({
  worktreePath,
  template = IMPLEMENTER_TASK_TEMPLATE,
} = {}) {
  return TOKEN_PATHS.reduce(
    (text, [token, relative]) => text.replaceAll(token, fillToken(worktreePath, relative)),
    template,
  )
}
