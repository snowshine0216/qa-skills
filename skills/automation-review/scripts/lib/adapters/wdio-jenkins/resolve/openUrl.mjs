// Open URL: the page-object helper's `new URL(\`app/${projectId}/${dossierId}…\`)` template,
// learned from the saved page-object source, then derived from baseUrl + GUIDs. Also the custom-app
// concatenation `new URL('app/config/' + id, baseUrl)` (BasePage.openCustomAppById; SPEC-hand-check
// F1 shape (a)): the `config` shape, URL <baseUrl>app/config/<id>, sourced at the spec call. Pure.
import { derived, isResolved, resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { collect, keyName, propName } from './ast.mjs'

const PROJECT_PARAM = /^project(Id|ID)$/
const OBJECT_PARAM = /^(dossierId|documentId|documentID|objectId|reportId)$/
const MAX_DELEGATION = 2


/** Parameter roles: keyed (first param destructured) or positional, with literal defaults. */
const paramsOf = (fn) => {
  const [first] = fn.params
  if (first?.type === 'ObjectPattern') {
    const keyed = first.properties.filter((p) => p.type === 'Property').map((p) => ({ name: keyName(p), def: p.value.type === 'AssignmentPattern' ? p.value.right : null }))
    return { positional: null, keyed }
  }
  const names = fn.params.map((p) => (p.type === 'AssignmentPattern' ? p.left.name : p.name))
  const project = names.findIndex((n) => PROJECT_PARAM.test(n ?? ''))
  const object = names.findIndex((n) => OBJECT_PARAM.test(n ?? ''))
  return { positional: project >= 0 ? { project, object } : null, keyed: [] }
}

const CONFIG_PREFIX = 'app/config/'

// `new URL('app/config/' + id, …)`: the config shape with the id parameter's role (keyed or positional).
const idParamOf = (fn, name) => {
  const [first] = fn.params
  if (first?.type === 'ObjectPattern') return first.properties.some((p) => p.type === 'Property' && keyName(p) === name) ? { keyed: name } : null
  const index = fn.params.findIndex((p) => (p.type === 'AssignmentPattern' ? p.left.name : p.name) === name)
  return index >= 0 ? { index } : null
}

const configShape = (fn) => {
  const concat = collect(fn.body, (n) => n.type === 'NewExpression' && n.callee.name === 'URL' && n.arguments[0]?.type === 'BinaryExpression')
    .map((n) => n.arguments[0])
    .find((b) => b.operator === '+' && b.left.type === 'Literal' && b.left.value === CONFIG_PREFIX && b.right.type === 'Identifier')
  const idParam = concat ? idParamOf(fn, concat.right.name) : null
  return idParam ? { kind: 'config', idParam } : null
}

const appTemplates = (fn) =>
  collect(fn.body, (n) => n.type === 'NewExpression' && n.callee.name === 'URL' && n.arguments[0]?.type === 'TemplateLiteral')
    .map((n) => n.arguments[0])
    .filter((t) => t.quasis[0].value.cooked.startsWith('app/') && t.expressions.every((e) => e.type === 'Identifier'))

const shapeOfTemplate = (t) => {
  const names = t.expressions.map((e) => e.name)
  const q = t.quasis.map((x) => x.value.cooked)
  if (names.length === 2 && PROJECT_PARAM.test(names[0]) && OBJECT_PARAM.test(names[1]) && q[0] === 'app/' && q[1] === '/') {
    return { kind: q[2].startsWith('/edit') ? 'edit' : 'open', suffix: q[2] }
  }
  if (names.length === 1 && PROJECT_PARAM.test(names[0]) && q[0] === 'app/') return { kind: 'create', createPath: q[1] }
  return null
}

const projectDefault = (params) => {
  const def = params.keyed.find((p) => PROJECT_PARAM.test(p.name ?? ''))?.def
  return def?.type === 'Literal' && typeof def.value === 'string' ? { value: def.value, line: def.loc.start.line } : null
}

const delegated = (program, fn, depth) =>
  collect(fn.body, (n) => n.type === 'CallExpression' && n.callee.object?.type === 'ThisExpression')
    .map((n) => learnUrlShape(program, propName(n.callee), depth + 1))
    .find(Boolean) ?? null

const learnIn = (program, { path, fn }, method, depth) => {
  const own = appTemplates(fn).map(shapeOfTemplate).find(Boolean) ?? configShape(fn)
  const shape = own ?? (depth < MAX_DELEGATION ? delegated(program, fn, depth) : null)
  if (!shape) return null
  const params = paramsOf(fn)
  const line = fn.loc.start.line
  return { kind: shape.kind, suffix: shape.suffix, createPath: shape.createPath, idParam: shape.idParam, method, path, line, positional: params.positional, projectDefault: projectDefault(params) }
}

/** The URL shape of a page-object method, learned from the saved sources, or null. */
export const learnUrlShape = (program, method, depth = 0) => {
  const defs = method ? program.methods.get(method) ?? [] : []
  return defs.map((d) => learnIn(program, d, method, depth)).find(Boolean) ?? null
}

const createUrl = ({ baseUrl, project, shape, callSource }) => {
  const missing = [['baseUrl', baseUrl], ['project.guid', project.guid]].filter(([, f]) => !isResolved(f)).map(([n]) => n)
  if (missing.length > 0) return unresolved(`need ${missing.join(', ')}`)
  return resolved(`${baseUrl.value}app/${project.guid.value}${shape.createPath}`, callSource)
}

const configUrl = ({ baseUrl, object, callSource }) => {
  const missing = [['baseUrl', baseUrl], ['object.guid', object.guid]].filter(([, f]) => !isResolved(f)).map(([n]) => n)
  if (missing.length > 0) return unresolved(`need ${missing.join(', ')}`)
  return resolved(`${baseUrl.value}${CONFIG_PREFIX}${object.guid.value}`, callSource)
}

/** openUrl Field: derived for open/edit (or a plain constant reference), spec-sourced for a create or custom-app path. */
export const resolveOpenUrl = ({ baseUrl, project, object, shape, callSource }) => {
  if (shape?.kind === 'unknown') return unresolved(`need the URL shape of ${shape.method} (no app/ URL template found in the page objects read)`)
  if (shape?.kind === 'create') return createUrl({ baseUrl, project, shape, callSource })
  if (shape?.kind === 'config') return configUrl({ baseUrl, object, callSource })
  const suffix = shape?.suffix ?? ''
  return derived({ baseUrl, 'project.guid': project.guid, 'object.guid': object.guid }, (v) => `${v.baseUrl}app/${v['project.guid']}/${v['object.guid']}${suffix}`)
}
