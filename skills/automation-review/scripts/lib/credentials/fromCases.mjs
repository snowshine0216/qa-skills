// Credential records a run's cases carry (SPEC D7), pure: the login account, the web-server account
// and the hand-setup account, each keyed per Library host and user. Newest build wins per key.
import { isResolved } from '../../../../../lib/qa-review/index.mjs'
import { credentialKey, hostOf } from '../../../../../lib/credential-store/keys.mjs'

const CI_SOURCE = 'derived:account.ciPassword'
const valueOf = (f) => (isResolved(f) && typeof f.value === 'string' ? f.value : '')

const sourceOf = (c) => `${c.job}#${c.build?.number ?? '?'}`
const stampOf = (c) => `${c.build?.timestamp ?? ''}|${String(c.build?.number ?? 0).padStart(12, '0')}`

const recordOf = (c, host, userField, passField, role) => ({
  host, user: valueOf(userField), password: valueOf(passField), role, source: sourceOf(c), stamp: stampOf(c),
})

const caseRecords = (c) => {
  const host = hostOf(valueOf(c.baseUrl))
  const a = c.account ?? {}
  const role = a.password?.source === CI_SOURCE ? 'ci' : 'spec'
  return [
    recordOf(c, host, a.user, a.password, role),
    recordOf(c, host, a.webServerUser, a.webServerPassword, 'webserver'),
    recordOf(c, host, c.setupAccount?.user, c.setupAccount?.password, 'spec'),
  ].filter((r) => r.host && r.user && r.password)
}

/** @returns {{host,user,role,password,source}[]} deduped by key, the newest build's record kept */
export const credentialRecordsOf = (cases) => {
  const newest = (cases ?? []).flatMap(caseRecords).reduce((acc, r) => {
    const key = credentialKey(r)
    return acc.has(key) && acc.get(key).stamp >= r.stamp ? acc : new Map(acc).set(key, r)
  }, new Map())
  return [...newest.values()].map(({ stamp, ...r }) => r)
}
