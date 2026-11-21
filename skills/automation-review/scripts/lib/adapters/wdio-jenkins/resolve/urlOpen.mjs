// Open by a URL the script builds (SPEC-hand-check F1h, coordinator decisions (a) and (c)), pure.
// The it block's first navigation call (`browser.url(x)`, `openUrl(x)`, `navigateTo(x)`,
// `…WithUrl(x)`) whose argument evaluates to a URL from constants and the base URL
// (`browser.options.baseUrl + 'app/' + X.project.id + '/' + X.id`, a template literal, or a static
// helper such as generateViewDossierLink: evaluate.mjs) opens that URL, sourced at the call. The
// project and object are the constant shaped { id, name, project } the it block references whose ids
// the URL carries (`<baseUrl>app/<project>/<object>…`); without one the case keeps what objects.mjs
// found. A base URL the test repo's urlParser would change, the CI user in a URL or a runtime part
// leave the open URL unresolved with the reason.
import { isResolved, resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { collect, compact, propName, sourceText } from './ast.mjs'
import { evaluate } from './evaluate.mjs'
import { constantWithIds } from './objects.mjs'

const NAVIGATION = /^(url|openUrl|navigateTo)$|WithUrl$/
const APP_PATH = /^app\/([0-9A-F]{32})\/([0-9A-F]{32})(?:[/?#]|$)/i

const methodOf = (call) => (call.callee.type === 'Identifier' ? call.callee.name : propName(call.callee) ?? '')
const isNavigation = (n) => n.type === 'CallExpression' && NAVIGATION.test(methodOf(n)) && n.arguments.length > 0

// What the test repo's urlParser does to a base URL; it must be a no-op for the case's base URL.
const urlParserKeeps = (base) => !/[?#]/.test(base) && !base.includes('app/config/') && base.endsWith('/')

const basePart = (piece, baseUrl) => {
  if (!isResolved(baseUrl)) return { reason: `need baseUrl: ${baseUrl?.unresolved ?? 'not in the console'}` }
  if (piece.parsed && !urlParserKeeps(baseUrl.value)) return { reason: `urlParser would change the base URL ${baseUrl.value}` }
  return { text: baseUrl.value }
}

/** The URL text of an evaluated value, or { reason }. */
export const urlText = (val, baseUrl) => {
  if (val.kind === 'lit' && typeof val.value === 'string') return { value: val.value }
  if (val.kind === 'unknown') return { reason: val.reason }
  if (val.kind !== 'envTemplate') return { reason: 'not a string' }
  const parts = val.pieces.map((p) => (p.base ? basePart(p, baseUrl) : p.ci ? { reason: 'the URL holds the CI user' } : { text: p.text }))
  const bad = parts.find((p) => p.reason)
  return bad ? { reason: bad.reason } : { value: parts.map((p) => p.text).join('') }
}

const idsIn = (url, baseUrl) => {
  const base = isResolved(baseUrl) ? baseUrl.value : null
  const m = base && url.startsWith(base) ? APP_PATH.exec(url.slice(base.length)) : null
  return m ? { project: m[1], object: m[2] } : null
}

/** @returns {{ openUrl, project?, object? } | null} null when the it block navigates by no URL. */
export const urlOpen = (ctx, baseUrl) => {
  if (ctx.reason) return null
  const call = collect(ctx.it.body, isNavigation)[0]
  if (!call) return null
  const expr = compact(sourceText(ctx.module.text, call.callee))
  const text = urlText(evaluate(ctx.program, ctx.scope, call.arguments[0]), baseUrl)
  if (text.reason) return { openUrl: unresolved(`need the URL ${expr} opens (${text.reason})`) }
  const ids = idsIn(text.value, baseUrl)
  const objects = ids ? constantWithIds(ctx, ids.project, ids.object) : null
  if (!objects) return { openUrl: unresolved(`need the project and object of the URL ${expr} opens: no constant { id, project } of the it block carries its ids`) }
  return { openUrl: resolved(text.value, ctx.source(call.loc.start.line)), ...objects }
}
