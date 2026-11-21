// Account: the spec's loginPage.login(...) call (it block first, then its before hooks),
// followed to its constant and value. Password is secret. Pure.
import { isResolved, resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { collect, propName } from './ast.mjs'
import { evaluate, exprText, memberValue, sourceOf } from './evaluate.mjs'

const CI_CREDENTIALS = 'browsers.params.credentials'
const NO_LOGIN = 'need a loginPage.login call in the it block or its before hooks'

const isLoginCall = (n) =>
  n.type === 'CallExpression' && propName(n.callee) === 'login' && /loginPage$/i.test(propName(n.callee.object) ?? n.callee.object?.name ?? '')

const firstLogin = (ctx) => {
  const sites = [{ body: ctx.it.body, scope: ctx.scope }, ...ctx.hooks]
  return sites.map((s) => ({ call: collect(s.body, isLoginCall)[0], scope: s.scope })).find((s) => s.call) ?? null
}

// A string joining the CI user (`${browsers.params.credentials.username}_home`, F1h): resolved
// at its line once the console names the CI user. A base-URL piece is not a user name.
const ciTemplateField = (program, val, expr, ciUser) => {
  if (val.pieces.some((p) => p.base)) return unresolved(`need ${expr}: built from the base URL, not a user name`)
  if (!isResolved(ciUser)) return unresolved(`need the CI user for ${expr}: ${ciUser?.unresolved ?? 'not in the console'}`)
  const value = val.pieces.map((p) => (p.ci ? ciUser.value : p.text)).join('')
  return resolved(value, `spec:${val.module}@${program.sha8}:L${val.line}`)
}

const stringField = (program, val, expr, opts, ciUser) => {
  if (val.kind === 'lit' && typeof val.value === 'string') return resolved(val.value, sourceOf(program, val), opts)
  if (val.kind === 'envTemplate' && !opts?.secret) return ciTemplateField(program, val, expr, ciUser)
  if (val.kind === 'ci' && val.field === 'username' && !opts?.secret) return ciAccount(ciUser).user
  if (val.kind === 'unknown') return unresolved(`need ${expr} (${val.reason})`, opts)
  return unresolved(`need ${expr}: not a string constant`, opts)
}

// The CI password stands in when a credentials object takes it from the CI login (null = console's CI password).
const passwordField = (program, val, expr) => (val.kind === 'ci' ? null : stringField(program, val, expr, { secret: true }))

const credentialsOf = (program, scope, val, expr, ciUser) => {
  if (val.kind === 'ci' && val.field === 'credentials') return ciAccount(ciUser)
  const user = memberValue(program, scope, val, 'username')
  if (user.kind !== 'unknown' || !user.missing) {
    return { user: stringField(program, user, `${expr}.username`, undefined, ciUser), password: passwordField(program, memberValue(program, scope, val, 'password'), `${expr}.password`) }
  }
  const nested = memberValue(program, scope, val, 'credentials')
  if (nested.kind === 'obj' || nested.kind === 'ci') return credentialsOf(program, scope, nested, `${expr}.credentials`, ciUser)
  return { user: unresolved(`need ${expr}: no username or credentials property`), password: null }
}

const ciAccount = (ciUser) => ({
  user: isResolved(ciUser) ? resolved(ciUser.value, 'derived:account.ciUser') : unresolved(`need the CI user (login uses ${CI_CREDENTIALS}): ${ciUser.unresolved}`),
  password: null,
})

/**
 * One credentials argument (`consts.user.credentials`, `{ username, password }`, the CI credentials)
 * followed to its constant, the same way as the login's. `role` names the argument in a reason.
 * @returns {{ user: Field, password: Field|null }} password null = keep the console's CI password.
 */
export const resolveCredentials = ({ program, scope, node, ciUser, role }) => {
  const expr = node ? exprText(program, scope, node) : ''
  if (expr === CI_CREDENTIALS) return ciAccount(ciUser)
  const val = evaluate(program, scope, node)
  if (val.kind === 'obj' || val.kind === 'ci') return credentialsOf(program, scope, val, expr, ciUser)
  if (val.kind === 'unknown') return { user: unresolved(`need ${expr} (${role}): ${val.reason}`), password: null }
  return { user: unresolved(`need ${expr} (${role}): not a credentials constant`), password: null }
}

/** @returns {{ user: Field, password: Field|null }} password null = keep the console's CI password. */
export const resolveAccount = (ctx, { ciUser }) => {
  if (ctx.reason) return { user: unresolved(ctx.reason), password: null }
  const site = firstLogin(ctx)
  if (!site) return { user: unresolved(NO_LOGIN), password: null }
  const { program } = ctx
  const [arg0, arg1] = site.call.arguments
  const val = arg1 ? evaluate(program, site.scope, arg0) : null
  if (val?.kind === 'lit') {
    const expr = exprText(program, site.scope, arg0)
    return { user: stringField(program, val, expr), password: stringField(program, evaluate(program, site.scope, arg1), exprText(program, site.scope, arg1), { secret: true }) }
  }
  return resolveCredentials({ program, scope: site.scope, node: arg0, ciUser, role: 'login argument' })
}
