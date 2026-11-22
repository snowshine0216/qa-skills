// The account hand-setup logs in with (SPEC-hand-check F1, clarified in F1d), pure: the account the
// script passes to its setup call (secrets.setupAccount, written by `hand` only into the 0600 secrets
// file), else the case's own account; a step marked `account: 'case'` always runs as the case's account.
// The log records only the role word, never the user.
export const ACCOUNT_ROLES = Object.freeze(['setup account', 'case account'])

const isText = (v) => typeof v === 'string' && v !== ''
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/**
 * { role, user, password } from a parsed secrets file. `stepAccount` is the step's own account word
 * (clarified 2026-11-22): 'case' runs the step as the case account; 'setup' or none as above.
 */
export const loginAccount = (secrets, stepAccount) => {
  const setup = secrets.setupAccount
  if (stepAccount !== 'case' && isObject(setup) && isText(setup.user) && typeof setup.password === 'string') {
    return { role: ACCOUNT_ROLES[0], user: setup.user, password: setup.password }
  }
  return { role: ACCOUNT_ROLES[1], user: secrets.user, password: secrets.password }
}
