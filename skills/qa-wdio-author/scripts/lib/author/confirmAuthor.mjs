// I/O: worktree + script files + optional materialize; reports the close gate.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { ensureWorktree } from './ensureWorktree.mjs'
import { materializeAuthorFixtures } from './materializeFixtures.mjs'
import {
  WDIO_API_OBJECT_DESCRIPTION,
  WDIO_INFO_WINDOW,
  WDIO_LIST_VIEW,
  WDIO_SPEC_ELIGIBLE,
  WDIO_SPEC_PRIVILEGE,
} from './paths.mjs'
import { writeAuthorDiff } from './writeAuthorDiff.mjs'
import { writeScriptFiles } from './writeScriptFiles.mjs'

const EDIT_DESCRIPTION_MARKER = 'library-item-info-edit-description'

const REQUIRED_PATHS = Object.freeze([
  WDIO_SPEC_ELIGIBLE,
  WDIO_SPEC_PRIVILEGE,
  WDIO_API_OBJECT_DESCRIPTION,
])

const REQUIRED_MARKERS = Object.freeze([
  WDIO_INFO_WINDOW,
  WDIO_LIST_VIEW,
])

async function hasMarker(worktreePath, relative) {
  const path = join(worktreePath, relative)
  if (!await fileExists(path)) return false
  const text = await readFile(path, 'utf8')
  return text.includes(EDIT_DESCRIPTION_MARKER)
}

export async function requiredWdioFilesPresent(worktreePath) {
  for (const relative of REQUIRED_PATHS) {
    if (!await fileExists(join(worktreePath, relative))) return false
  }
  for (const relative of REQUIRED_MARKERS) {
    if (!await hasMarker(worktreePath, relative)) return false
  }
  return true
}

export async function confirmAuthor({ runDir, task = {}, env } = {}) {
  const { worktreePath } = ensureWorktree({ env })
  await writeScriptFiles({
    worktreePath,
    runDir,
    ineligibleUser: task.ineligible_user,
  })
  if (env?.TEST_SPAWN_OUTPUT_MODE === 'materialize' && String(env.VITEST ?? '').trim()) {
    await materializeAuthorFixtures(worktreePath)
  }
  await writeAuthorDiff({ worktreePath, runDir })
  return {
    worktreePath,
    requiredPresent: await requiredWdioFilesPresent(worktreePath),
  }
}
