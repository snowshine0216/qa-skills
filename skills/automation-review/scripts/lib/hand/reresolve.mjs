// F1e: a carried open call keeps the judgment of the run that made it but takes its open URL, steps
// and account from the CURRENT resolver, run again over that run's saved console and spec sources
// (evidence/_spec/<sha8>/, named with their sha256 in its gathered.json). Pure.
import { isResolved } from '../../../../../lib/qa-review/index.mjs'
import { extract } from '../adapters/wdio-jenkins/index.mjs'
import { URL_HELPER_MODULES } from '../adapters/wdio-jenkins/specSources.mjs'

/** The spec-derived fields a fresh extraction replaces (the judgment, `actual` and evidence stay). */
export const SPEC_FIELDS = Object.freeze(['project', 'object', 'openUrl', 'actions', 'expected'])
/** Optional spec-derived fields: taken from the fresh case when present, dropped when it has none. */
export const OPTIONAL_SPEC_FIELDS = Object.freeze(['specRefs', 'setup', 'cleanup', 'setupAccount', 'stepValues'])

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => Object.hasOwn(obj, k)).map((k) => [k, obj[k]]))
const omit = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)))

/** The earlier case with the fresh case's spec-derived fields (account user and password included). */
export const withFreshResolution = (kase, fresh) => ({
  ...omit(kase, OPTIONAL_SPEC_FIELDS),
  account: { ...kase.account, user: fresh.account.user, password: fresh.account.password },
  ...pick(fresh, SPEC_FIELDS),
  ...pick(fresh, OPTIONAL_SPEC_FIELDS),
})

/**
 * The URL-helper page objects the current gather reads (specSources.URL_HELPER_MODULES) that the
 * earlier run did not save: an open shape they define stays unknown to the re-resolution.
 */
export const missingHelpers = (specSources, specRoot) =>
  URL_HELPER_MODULES.map((m) => `${specRoot}/${m}`).filter((p) => !Object.hasOwn(specSources.files ?? {}, p))

// The open helper's URL shape is still unknown and the earlier run did not save a URL-helper page
// object (it was gathered before the current gather read it): `{ warning }` naming it, else {}.
const shapeUnknown = (kase) => !isResolved(kase.openUrl) && String(kase.openUrl?.unresolved).startsWith('need the URL shape of')
export const gapWarning = (kase, runId, missing) => (!shapeUnknown(kase) || missing.length === 0 ? {} : {
  warning: `hand: open call ${kase.caseId} re-resolved, open URL still unresolved: ${runId} saved no ${missing.join(', ')}`,
})

/** The raw of a case: same job and build number. */
export const isRawOf = (kase) => (raw) => raw.job === kase.job && raw.build?.number === kase.build?.number

/**
 * The case re-extracted from its raw with the current resolver (with the helper modules its saved
 * sources lack), or the reason it cannot be.
 * @returns {{ fresh: object, missing: string[] } | { reason: string }}
 */
export const freshCase = (raw, kase, { runId, profile }) => {
  if (!raw) return { reason: `job ${kase.job} #${kase.build?.number} is not in its gathered.json` }
  if (!raw.specSources) return { reason: 'no spec sources were saved for its job' }
  if (raw.specSources.error) return { reason: `its spec sources were not read (${raw.specSources.error})` }
  const fresh = extract(raw, { runId, profile }).find((c) => c.caseKey === kase.caseKey)
  return fresh ? { fresh, missing: missingHelpers(raw.specSources, profile.testRepo.specRoot) } : { reason: `the current extraction finds no ${kase.tcId} in job ${kase.job} #${kase.build?.number}` }
}
