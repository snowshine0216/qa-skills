export const CI_LABEL = 'web_dossier_ci'
export const CONFIG_FILE = 'ItemInfo_Description.config.xml'
export const SCRIPT_PATH = 'libraryTest/Jenkinsfile_web.groovy'
export const STORED_BRANCH = 'm2021'
export const CI_TRIGGER_FILENAME = 'ci_trigger.json'
export const DEFAULT_POLL_MS = 2000

/** Pure: empty, absent, or whitespace-only tcList is the halt-checklist / identity empty. */
export function isEmptyTcList(value) {
  return value == null || String(value).trim() === ''
}
