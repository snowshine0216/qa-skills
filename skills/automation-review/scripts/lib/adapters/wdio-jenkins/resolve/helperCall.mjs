// The first open/edit helper call of a site ({ body, scope }: the it block or a before hook), pure:
//   - a page-object method call whose URL shape the saved page objects teach (openUrl.mjs), or one
//     named like a URL open (`…ByUrl`, `…ById`, `openUrl`);
//   - one level deep, such a call inside a local function the site calls by name (an identifier
//     callee declared in the it block, a describe or the module: BCIN-9446_02's
//     `openReport(objectPromptAttributeReport, true)`), evaluated in a scope that binds each
//     parameter to the caller's argument in the caller's scope (an absent argument: the default
//     value where the function is defined; a destructured parameter: unknown).
// Calls are taken in source order. @returns {{ call, shape, scope, via? } | null}
import { collect, firstMapped, propName } from './ast.mjs'
import { localsFrame } from './context.mjs'
import { learnUrlShape } from './openUrl.mjs'
import { localFunction, paramsFrame } from './params.mjs'

const URL_NAME = /ByUrl$|ById$|^openUrl$/

const callsIn = (body) => collect(body, (n) => n.type === 'CallExpression')

const shapeOf = (program, name) => learnUrlShape(program, name) ?? (URL_NAME.test(name) ? { kind: 'unknown', method: name } : null)

const directCall = (program, call, scope) => {
  const name = propName(call.callee)
  const shape = name === null ? null : shapeOf(program, name)
  return shape ? { call, shape, scope } : null
}

const throughLocal = (program, call, scope) => {
  const local = call.callee.type === 'Identifier' ? localFunction(scope, call.callee.name) : null
  if (!local || call.arguments.some((a) => a.type === 'SpreadElement')) return null
  const params = paramsFrame(local.fn, call.arguments, scope, local.scope)
  const inner = { ...local.scope, frames: [localsFrame(local.fn.body), params, ...local.scope.frames] }
  const found = firstMapped(callsIn(local.fn.body), (c) => directCall(program, c, inner))
  return found ? { ...found, via: { fn: call.callee.name, line: call.loc.start.line, call } } : null
}

/** The first open/edit helper call of a site, directly or through a local function it calls. */
export const helperCall = (program, site) =>
  firstMapped(callsIn(site.body), (call) => directCall(program, call, site.scope) ?? throughLocal(program, call, site.scope))
