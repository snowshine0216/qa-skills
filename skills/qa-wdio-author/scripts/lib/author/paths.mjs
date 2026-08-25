// PURE: WEB_DOSSIER_ROOT / QA_WDIO_WORKTREE defaults and WDIO relative paths.
import { WDIO_BRANCH } from '../plan/authoringTargets.mjs'

export const DEFAULT_WEB_DOSSIER_ROOT = '/Users/xuyin/Documents/Repository/web-dossier'
export const DEFAULT_WDIO_WORKTREE = `/Users/xuyin/.grok/worktrees/web-dossier/${WDIO_BRANCH}`

export const WDIO_CONFIG_XML = 'tests/wdio/specs/regression/config/ItemInfo_Description.config.xml'
export const WDIO_OBJECTS_JS = 'tests/wdio/specs/regression/itemInfoDescription/objects.js'
export const WDIO_USERS_JS = 'tests/wdio/specs/regression/itemInfoDescription/users.js'
export const WDIO_SPEC_ELIGIBLE = 'tests/wdio/specs/regression/itemInfoDescription/ItemInfo_Description.spec.js'
export const WDIO_SPEC_PRIVILEGE = 'tests/wdio/specs/regression/itemInfoDescription/ItemInfo_Description_Privilege.spec.js'
export const WDIO_API_OBJECT_DESCRIPTION = 'tests/wdio/api/objectDescription.js'
export const WDIO_INFO_WINDOW = 'tests/wdio/pageObjects/library/InfoWindow.js'
export const WDIO_LIST_VIEW = 'tests/wdio/pageObjects/library/ListView.js'

export const WDIO_TRACER_PATHS = Object.freeze([
  WDIO_CONFIG_XML,
  WDIO_OBJECTS_JS,
  WDIO_USERS_JS,
  WDIO_SPEC_ELIGIBLE,
  WDIO_SPEC_PRIVILEGE,
  WDIO_API_OBJECT_DESCRIPTION,
  WDIO_INFO_WINDOW,
  WDIO_LIST_VIEW,
])

const override = (env, key) => String(env?.[key] ?? '').trim()

export function resolveWebDossierRoot(env = {}) {
  return override(env, 'WEB_DOSSIER_ROOT') || DEFAULT_WEB_DOSSIER_ROOT
}

export function resolveWdioWorktree(env = {}) {
  return override(env, 'QA_WDIO_WORKTREE') || DEFAULT_WDIO_WORKTREE
}
