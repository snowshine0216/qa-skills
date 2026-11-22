// Setup and cleanup steps for a TC that opens a runtime REST copy (SPEC-hand-check, Clarified
// 2026-11-22: runtime REST copies), pure. The open call is openDossierById, editDossierByUrl or
// editReportByUrl (LibraryPage at the failing commit) with `dossierId: <copy>.id`, the copy made in
// the it block by a local copy helper (copyStep.mjs). The TC gets, in this order:
//   setup:   custom-app.create for each app id variable the it block (or a local function it calls)
//            uses that the script creates over REST (setup.mjs), then object.copy for every copy the
//            it block makes, in source order; the opened copy carries `open: { app, projectId, suffix }`
//            (app = the `as` of the app step its applicationId names, else null), from which
//            hand-setup composes the open URL after all steps (lib/hand/setup/openUrl.mjs);
//   cleanup: object.delete when the script deletes through the same client (`<client>.deleteObject`),
//            then custom-app.delete when it deletes the app.
// Each step names its account: 'setup' (setupAccount: the app create's credentials, else the copy
// client's) or 'case' (the copy client logs in as the case's own account). All or nothing: a copy, an
// app or an account that does not resolve → {} (a tool gap, never a guess).
import { GUID_PATTERN, isResolved } from '../../../../../../../lib/qa-review/index.mjs'
import { resolveCredentials } from './account.mjs'
import { collect, propName } from './ast.mjs'
import { copyHelperOf, copyStepOf, originOf } from './copyStep.mjs'
import { evaluate } from './evaluate.mjs'
import { localFunction } from './params.mjs'
import { appAccountOf, appCleanupOf, appCreateOf, appNames } from './setup.mjs'

// LibraryPage methods whose URL template takes an applicationId (app/config/<app>/<project>/<id>…).
const COPY_OPENS = Object.freeze({ openDossierById: { app: true }, editDossierByUrl: { app: true }, editReportByUrl: { app: false } })
const SUFFIXES = new Set(['', '/edit'])

const unwrap = (n) => (n?.type === 'AwaitExpression' ? unwrap(n.argument) : n)
const property = (obj, key) => (obj?.type === 'ObjectExpression' ? obj.properties.find((p) => p.type === 'Property' && !p.computed && (p.key.name ?? p.key.value) === key)?.value ?? null : null)

// Every `const <as> = await <copy helper>(…)` of the it block, as { call, scope, as }.
const copyCalls = (ctx) => collect(ctx.it.body, (n) => n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && unwrap(n.init)?.type === 'CallExpression', { skipFunctions: true })
  .map((d) => ({ call: unwrap(d.init), scope: ctx.scope, as: d.id.name }))
  .filter((c) => copyHelperOf(ctx.scope, c.call) !== null)

const guidOf = (program, scope, node) => {
  const v = node ? evaluate(program, scope, node) : null
  return v?.kind === 'lit' && GUID_PATTERN.test(String(v.value)) ? v.value : null
}

// The open's target: { call (the copy call it opens), app (an id variable name | null), projectId }, or null.
const openTarget = (program, open) => {
  const how = COPY_OPENS[open.method]
  const arg = open.call.arguments[0]
  const dossier = property(arg, 'dossierId')
  if (!how || !SUFFIXES.has(open.shape?.suffix ?? null) || dossier?.type !== 'MemberExpression' || propName(dossier) !== 'id') return null
  const copy = originOf(open.scope, dossier.object)
  const appNode = how.app ? property(arg, 'applicationId') : null
  const app = appNode ? originOf(open.scope, appNode) : { node: null, name: null }
  const noApp = app.node?.type === 'Literal' && app.node.value === null
  const projectId = guidOf(program, open.scope, property(arg, 'projectId'))
  if (!copy.node || (app.node && !noApp) || !projectId) return null
  return { call: copy.node, app: noApp ? null : app.name, projectId }
}

// The id variables the it block uses, directly or in the local functions it calls (one level).
const usedNames = (ctx) => {
  const ids = collect(ctx.it.body, (n) => n.type === 'Identifier')
  const locals = ids.map((n) => localFunction(ctx.scope, n.name)).filter(Boolean)
  return [...new Set([...ids, ...locals.flatMap((l) => collect(l.fn.body, (n) => n.type === 'Identifier'))].map((n) => n.name))]
}

const sameUser = (a, b) => isResolved(a?.user) && isResolved(b?.user) && a.user.value === b.user.value

// The account role of the copy steps and the setupAccount, or null when they need a third account.
const accounts = ({ appAccount, copyAccount, caseUser }) => {
  if (isResolved(copyAccount.user) && isResolved(caseUser) && copyAccount.user.value === caseUser.value) return { role: 'case', setupAccount: appAccount }
  if (!appAccount) return { role: 'setup', setupAccount: copyAccount }
  if (sameUser(copyAccount, appAccount)) return { role: 'setup', setupAccount: appAccount }
  return isResolved(copyAccount.user) ? null : { role: 'case', setupAccount: appAccount }
}

// The app steps for the id variables the it block uses, or null when one of them does not resolve.
const appSetup = (ctx, open, ciUser) => {
  const created = appNames(ctx)
  const names = usedNames(ctx).filter((name) => created.has(name))
  const apps = names.map((name) => ({ name, app: appCreateOf(ctx, name, open.line) }))
  if (apps.some((a) => !a.app)) return null
  const accountsOf = apps.map((a) => appAccountOf(ctx, a.app.create, ciUser))
  if (accountsOf.some((acc) => !sameUser(acc, accountsOf[0]) && isResolved(acc.user))) return null
  const steps = apps.map((a) => ({ recipe: 'custom-app.create', account: 'setup', args: { as: a.name, body: a.app.body }, source: a.app.source }))
  const cleanup = apps.map((a) => appCleanupOf(ctx, a.name)).find(Boolean)
  return { steps, account: accountsOf[0] ?? null, cleanup: cleanup ? [{ ...cleanup, account: 'setup' }] : [] }
}

const deleteOf = (ctx, clientName, role) => {
  const del = collect(ctx.module.ast, (n) => n.type === 'CallExpression' && propName(n.callee) === 'deleteObject' && n.callee.object.type === 'Identifier' && n.callee.object.name === clientName)[0]
  return del ? [{ recipe: 'object.delete', account: role, args: {}, source: ctx.source(del.loc.start.line) }] : []
}

/** { setup, setupAccount, cleanup? } for an open of a runtime REST copy, else {}. */
export const resolveCopySetup = (ctx, open, { ciUser, caseUser } = {}) => {
  if (ctx.reason || !open?.call || !open.scope || open.hook) return {}
  const target = openTarget(ctx.program, open)
  const copies = target ? copyCalls(ctx).map((c) => ({ ...c, out: copyStepOf(ctx, c) })) : []
  const opened = copies.find((c) => c.call === target?.call)
  if (!opened || copies.some((c) => !c.out) || new Set(copies.map((c) => c.out.client.name)).size !== 1) return {}
  const apps = appSetup(ctx, open, ciUser)
  if (!apps || (target.app && !apps.steps.some((s) => s.args.as === target.app))) return {}
  const { client } = opened.out
  const copyAccount = resolveCredentials({ program: ctx.program, scope: client.scope, node: client.node, ciUser, role: 'copy client credentials' })
  const roles = accounts({ appAccount: apps.account, copyAccount, caseUser })
  if (!roles) return {}
  const openOf = (c) => (c === opened ? { open: { app: target.app, projectId: target.projectId, suffix: open.shape.suffix } } : {})
  const steps = copies.map((c) => ({ ...c.out.step, account: roles.role, args: { ...c.out.step.args, ...openOf(c) } }))
  const cleanup = [...deleteOf(ctx, client.name, roles.role), ...apps.cleanup]
  return { setup: [...apps.steps, ...steps], setupAccount: roles.setupAccount, ...(cleanup.length > 0 ? { cleanup } : {}) }
}
