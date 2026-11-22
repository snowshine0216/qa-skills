// hand-setup's files in hand/<slug>/ (SPEC-hand-check F1 "Evidence on disk"), I/O edge.
//   setup.log.json  a JSON list of { recipe, status, at, account? }: nothing else (no token, cookie,
//                   user or password; account is the role word 'setup account' | 'case account', F1d).
// The created state { created, deleted, objects } (the app ids and, clarified 2026-11-22, the copies
// { id, type, projectId } this check's setup made, for its cleanup; `deleted` lists both kinds) lives in
// hand/secrets/<slug>.ids.json (0600), next to the secrets file and outside the agent's hand/<slug>/ folder
// (security audit H1 (c): a forged hand/<slug>/setup.ids.json once made --cleanup delete any app).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../runstate/runFolder.mjs'
import { ACCOUNT_ROLES } from './account.mjs'

export const SETUP_LOG = 'setup.log.json'
export const SETUP_STATE_SUFFIX = '.ids.json'

/** The state file of a check: hand/secrets/<slug>.ids.json next to its secrets file hand/secrets/<slug>.json. */
export const setupStatePath = (secretsFile) => `${secretsFile.replace(/\.json$/, '')}${SETUP_STATE_SUFFIX}`

const readJson = async (path) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

const strings = (v) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string') : [])

const roleOf = (account) => (ACCOUNT_ROLES.includes(account) ? { account } : {})

/** Append one entry, keeping only recipe, status, at and the account role word. */
export const appendSetupLog = async (dir, { recipe, status, at, account }) => {
  const prior = await readJson(join(dir, SETUP_LOG))
  const list = Array.isArray(prior) ? prior : []
  await writeJsonAtomic(join(dir, SETUP_LOG), [...list, { recipe: String(recipe), status: String(status), at: String(at), ...roleOf(account) }])
}

const GUID = /^[0-9A-F]{32}$/i
const isCopy = (o) => o !== null && typeof o === 'object' && GUID.test(String(o.id)) && typeof o.id === 'string' &&
  Number.isInteger(o.type) && o.type > 0 && typeof o.projectId === 'string' && GUID.test(o.projectId)
const copies = (v) => (Array.isArray(v) ? v.filter(isCopy).map(({ id, type, projectId }) => ({ id, type, projectId })) : [])

/** { created, deleted, objects } of the state file (empty when missing or unreadable). */
export const readSetupState = async (file) => {
  const state = await readJson(file)
  return { created: strings(state?.created), deleted: strings(state?.deleted), objects: copies(state?.objects) }
}

export const writeSetupState = (file, state) =>
  writeJsonAtomic(file, { created: [...state.created], deleted: [...state.deleted], objects: copies(state.objects) })
