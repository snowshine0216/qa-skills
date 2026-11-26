// `env:<KEY>` references to the credential store, resolved only at the typing boundaries.
import { readCredential, readCredentialSync } from '../../../../../lib/credential-store/storeIo.mjs'
import { credentialKey, hostOf } from '../../../../../lib/credential-store/keys.mjs'
import { credentialPaths } from './saveRun.mjs'
import { dataRootOf } from '../runstate/dataRoot.mjs'

const PREFIX = 'env:'

export const refOf = (key) => `${PREFIX}${key}`
export const isRef = (v) => typeof v === 'string' && /^env:AREVIEW_CRED_[A-Z0-9_]+_PASS$/.test(v)

/** The env file the refs read: AREVIEW_CRED_ENV_FILE under the test seam only is not offered; the main root's .env. */
export const envPathFor = (env = process.env) => credentialPaths(dataRootOf(env)).envPath

/** The password a ref names ('' when the store lacks it); a non-ref value passes through. */
export const resolvePassword = async (value, env = process.env) => {
  if (!isRef(value)) return value
  return (await readCredential({ envPath: envPathFor(env), key: value.slice(PREFIX.length) })) ?? ''
}

/** The `env:` ref for host + user when the store has the key, else null. */
export const refIfStored = async ({ baseUrl, user, envPath }) => {
  if (!user) return null
  const key = credentialKey({ host: hostOf(baseUrl), user })
  return (await readCredential({ envPath, key })) ? refOf(key) : null
}

/** Sync twin for the typing scripts: the password of a ref ('' when the store lacks it), else the value itself. */
export const resolvePasswordSync = (value, env = process.env) =>
  (isRef(value) ? readCredentialSync({ envPath: envPathFor(env), key: value.slice(PREFIX.length) }) ?? '' : value)

const resolvedText = (f) => (f && Object.hasOwn(f, 'value') && typeof f.value === 'string' ? f.value : '')

/** The store refs of a hand group: { password?, setup? } for the keys the store holds (none: {}). */
export const refsOfGroup = async (group, envPath) => {
  const base = resolvedText(group.kase.baseUrl)
  const password = await refIfStored({ baseUrl: base, user: resolvedText(group.kase.account?.user), envPath })
  const setup = await refIfStored({ baseUrl: base, user: resolvedText(group.kase.setupAccount?.user), envPath })
  return { ...(password ? { password } : {}), ...(setup ? { setup } : {}) }
}

/** The stored password for the case's login account (null when none or the store lacks it). */
export const storedPasswordOf = async (kase, envPath) => {
  const key = credentialKey({ host: hostOf(resolvedText(kase.baseUrl)), user: resolvedText(kase.account?.user) })
  return readCredential({ envPath, key })
}
