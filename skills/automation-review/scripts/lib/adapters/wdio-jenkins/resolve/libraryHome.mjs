// Library home open by name (SPEC-hand-check F1h, coordinator decision 3), pure. When the script's
// only way into the object is opening it by name from the Library home — no open helper call, no URL
// navigation in the it block or its before hooks, and a `libraryPage.<…Dossier…>(<name>)` call whose
// name argument is a string constant — the open path is the Library home URL the script uses:
// `<baseUrl>app` (LibraryPage builds the home route as `${baseUrl}/app`), sourced
// `library-home (script opens "<name>" by name)`. Project and object stay candidates (objects.mjs).
// Decision (b): a script that navigates by no URL, opens no object (no by-name call) and acts on the
// Library page or its sidebar (`libraryPage.*`, `sidebar.*`) stays on the Library home: the same URL,
// sourced `library-home (script stays on the Library home)`; project and object are not needed.
import { STAYS_HOME_SOURCE, resolved, unresolved, isResolved } from '../../../../../../../lib/qa-review/index.mjs'
import { chainRoot, collect, neutralize, propName } from './ast.mjs'
import { evaluate } from './evaluate.mjs'
import { learnUrlShape } from './openUrl.mjs'

const BY_NAME = /Dossier/
// Going to a page: browser.url(x), openUrl(x), navigateTo(x), …WithUrl(x), …ByUrl(x), …ById(x).
// Reading the URL (currentURL(), getUrl()) is not a navigation.
const NAVIGATES = /^(url|openUrl|navigateTo)$|WithUrl$|ByUrl$|ById$/i

const methodOf = (call) => (call.callee.type === 'Identifier' ? call.callee.name : propName(call.callee) ?? '')
const callsIn = (body) => collect(body, (n) => n.type === 'CallExpression')

// A call that goes to a page by URL (NAVIGATES) or a learned open helper.
const navigates = (program) => (call) => {
  const method = methodOf(call)
  return NAVIGATES.test(method) || learnUrlShape(program, method) !== null
}

const isByName = (call) => call.callee.type === 'MemberExpression' && call.callee.object.type === 'Identifier' &&
  call.callee.object.name === 'libraryPage' && BY_NAME.test(methodOf(call)) && call.arguments.length > 0

const nameOf = (program, scope, call) => {
  const val = evaluate(program, scope, call.arguments[0])
  return val.kind === 'lit' && typeof val.value === 'string' && val.value !== '' ? val.value : null
}

// The it block's calls, or null when it or a before hook navigates by URL.
const homeCalls = (ctx) => {
  if (ctx.reason) return null
  const own = callsIn(ctx.it.body)
  const hooks = ctx.hooks.flatMap((h) => callsIn(h.body))
  return [...own, ...hooks].some(navigates(ctx.program)) ? null : own
}

/** The name the script opens from the Library home, or null when that is not its only way in. */
export const libraryHomeName = (ctx) => {
  const first = homeCalls(ctx)?.find(isByName)
  return first ? nameOf(ctx.program, ctx.scope, first) : null
}

const HOME_ROOTS = new Set(['libraryPage', 'sidebar'])

/** The script stays on the Library home: no URL navigation, no object opened, a Library page or sidebar action. */
export const staysOnLibraryHome = (ctx) => {
  const own = homeCalls(ctx)
  return Boolean(own) && !own.some(isByName) && own.some((c) => HOME_ROOTS.has(chainRoot(c.callee)))
}

export const NOT_NEEDED = 'not needed: the script stays on the Library home'

/** The open path of a script that stays on the Library home; project and object not needed. */
export const staysHomePath = (baseUrl) => {
  const none = unresolved(NOT_NEEDED)
  const openUrl = isResolved(baseUrl) ? resolved(`${baseUrl.value}app`, STAYS_HOME_SOURCE) : unresolved('need baseUrl (library-home: the script stays on the Library home)')
  return { project: { name: none, guid: none }, object: { name: none, guid: none }, openUrl }
}

/** The library-home open URL Field for a name, or unresolved naming what is missing. */
export const libraryHomeUrl = (baseUrl, name) => {
  const source = `library-home (script opens "${neutralize(name).replace(/[\r\n]+/g, ' ')}" by name)`
  return isResolved(baseUrl) ? resolved(`${baseUrl.value}app`, source) : unresolved(`need baseUrl (library-home: script opens "${neutralize(name)}" by name)`)
}
