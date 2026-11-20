// The account hand-setup logs in with (SPEC-hand-check F1, clarified in F1d), pure: the account the
// script passes to its setup call (secrets.setupAccount, written by `hand` only into the 0600 secrets
// file), else the case's own account. The log records only the role word, never the user.
export const ACCOUNT_ROLES = Object.freeze(['setup account', 'case account'])

const isText = (v) => typeof v === 'string' && v !== ''
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** { role, user, password } from a parsed secrets file. */
export const loginAccount = (secrets) => {
  const setup = secrets.setupAccount
  if (isObject(setup) && isText(setup.user) && typeof setup.password === 'string') {
    return { role: ACCOUNT_ROLES[0], user: setup.user, password: setup.password }
  }
  return { role: ACCOUNT_ROLES[1], user: secrets.user, password: secrets.password }
}
