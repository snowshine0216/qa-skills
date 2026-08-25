// I/O: transcribe plan + run-dir bind_map.json into worktree XML / objects.js / users.js.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseJsonNamed, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import {
  WDIO_CONFIG_XML,
  WDIO_OBJECTS_JS,
  WDIO_USERS_JS,
} from './paths.mjs'
import { parseSelectedTcs } from './parseSelectedTcs.mjs'
import { renderConfigXml } from './renderConfigXml.mjs'
import { renderObjectsJs } from './renderObjectsJs.mjs'
import { renderUsersJs } from './renderUsersJs.mjs'

const usernameOf = (ineligibleUser) => {
  if (typeof ineligibleUser === 'string') return ineligibleUser
  return String(ineligibleUser?.username ?? '')
}

async function readBindMap(runDir) {
  const bindPath = join(runDir, 'bind_map.json')
  return parseJsonNamed(await readFile(bindPath, 'utf8'), bindPath)
}

async function writePath(worktreePath, relative, contents) {
  const dest = join(worktreePath, relative)
  await writeFileAtomic(dest, contents)
  return dest
}

export async function writeScriptFiles({ worktreePath, runDir, ineligibleUser } = {}) {
  const selectedTcs = parseSelectedTcs(
    await readFile(join(runDir, 'automation_plan.md'), 'utf8'),
  )
  const xmlPath = await writePath(
    worktreePath, WDIO_CONFIG_XML, renderConfigXml(selectedTcs),
  )
  const objectsPath = await writePath(
    worktreePath, WDIO_OBJECTS_JS, renderObjectsJs(await readBindMap(runDir)),
  )
  const usersSource = renderUsersJs({
    username: usernameOf(ineligibleUser),
    selectedTcs,
  })
  if (usersSource == null) return { written: [xmlPath, objectsPath] }
  const usersPath = await writePath(worktreePath, WDIO_USERS_JS, usersSource)
  return { written: [xmlPath, objectsPath, usersPath] }
}
