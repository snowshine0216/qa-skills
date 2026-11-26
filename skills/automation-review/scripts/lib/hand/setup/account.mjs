// The account hand-setup logs in with (SPEC-hand-check F1, clarified in F1d), pure: the account the
// script passes to its setup call (secrets.setupAccount, written by `hand` only into the 0600 secrets
// file), else the case's own account; a step marked `account: 'case'` always runs as the case's account.
// The log records only the role word, never the user.
export const ACCOUNT_ROLES = Object.freeze(['setup account', 'case account'])

import { resolvePasswordSync } from '../../credentials/resolveRef.mjs'

const isText = (v) => typeof v === 'string' && v !== ''
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// D7: `passwordRef: 'env:<KEY>'` is read from the credential store here, at the typing boundary.
const passwordOf = (record) => {
  if (typeof record.passwordRef === 'string') return resolvePasswordSync(record.passwordRef)
  return typeof record.password === 'string' ? record.password : null
}

/**
 * { role, user, password } from a parsed secrets file. `stepAccount` is the step's own account word
 * (clarified 2026-11-22): 'case' runs the step as the case account; 'setup' or none as above.
 */
export const loginAccount = (secrets, stepAccount) => {
  const setup = secrets.setupAccount
  const setupPassword = isObject(setup) ? passwordOf(setup) : null
  if (stepAccount !== 'case' && isText(setup?.user) && setupPassword !== null) {
    return { role: ACCOUNT_ROLES[0], user: setup.user, password: setupPassword }
  }
  return { role: ACCOUNT_ROLES[1], user: secrets.user, password: passwordOf(secrets) ?? '' }
}
