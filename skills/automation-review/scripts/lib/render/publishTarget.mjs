// Where the publish copy goes (SPEC-report-render "Versions and publishing"). Pure.
// Folder: AUTOMATION_REVIEW_PUBLISH_DIR (tests and operators), else the profile's publish.dir,
// else ~/Work/qa-runs/review-html; `~` expanded. Names: areview-<profile>-<reviewDate>.html, and a
// differing earlier file kept as areview-<profile>-<reviewDate>-<sha8>.prior.html.
import { expandHome } from '../runstate/profile.mjs'

export const DEFAULT_PUBLISH_DIR = '~/Work/qa-runs/review-html'

/** @param {{ env, profile, home: string }} args */
export const publishDir = ({ env, profile, home }) =>
  expandHome(env?.AUTOMATION_REVIEW_PUBLISH_DIR || profile.publish?.dir || DEFAULT_PUBLISH_DIR, home)

export const publishName = (profileId, reviewDate) => `areview-${profileId}-${reviewDate}.html`

export const priorName = (profileId, reviewDate, sha) => `areview-${profileId}-${reviewDate}-${sha.slice(0, 8)}.prior.html`

/** Why a run is not published, or null when it is: --dry-run never publishes; publish.copy must be true. */
export const skipReason = ({ profile, run }) => {
  if (run.dryRun === true) return 'dry-run'
  if (profile.publish?.copy !== true) return 'publish.copy is false'
  return null
}

/**
 * Why an in-place re-render does not publish (#1265/#1266), or null: the copy of a date is shared by a run and its
 * same-day reruns, so only the newest run of the date (runstate/runId.mjs newestRunOf) owns it.
 */
export const laterOwnerReason = (run, newest) =>
  (newest && newest !== run.runId ? `a later run of ${run.reviewDate} owns the publish copy (${newest})` : null)
