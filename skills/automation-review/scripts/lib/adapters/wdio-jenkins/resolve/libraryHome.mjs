// Library home open by name (SPEC-hand-check F1h, coordinator decision 3), pure. When the script's
// only way into the object is opening it by name from the Library home — no open helper call, no URL
// navigation in the it block or its before hooks, and a `libraryPage.<…Dossier…>(<name>)` call whose
// name argument is a string constant — the open path is the Library home URL the script uses:
// `<baseUrl>app` (LibraryPage builds the home route as `${baseUrl}/app`), sourced
// `library-home (script opens "<name>" by name)`. Project and object stay candidates (objects.mjs).
import { resolved, unresolved, isResolved } from '../../../../../../../lib/qa-review/index.mjs'
import { collect, neutralize, propName } from './ast.mjs'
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

/** The name the script opens from the Library home, or null when that is not its only way in. */
export const libraryHomeName = (ctx) => {
  if (ctx.reason) return null
  const own = callsIn(ctx.it.body)
  const hooks = ctx.hooks.flatMap((h) => callsIn(h.body))
  if ([...own, ...hooks].some(navigates(ctx.program))) return null
  const first = own.find(isByName)
  return first ? nameOf(ctx.program, ctx.scope, first) : null
}

/** The library-home open URL Field for a name, or unresolved naming what is missing. */
export const libraryHomeUrl = (baseUrl, name) => {
  const source = `library-home (script opens "${neutralize(name).replace(/[\r\n]+/g, ' ')}" by name)`
  return isResolved(baseUrl) ? resolved(`${baseUrl.value}app`, source) : unresolved(`need baseUrl (library-home: script opens "${neutralize(name)}" by name)`)
}
