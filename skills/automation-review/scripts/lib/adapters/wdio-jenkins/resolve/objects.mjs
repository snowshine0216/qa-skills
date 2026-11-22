// Project and object of a TC: the first open/edit/create helper call in its it block (directly or
// through a local function it calls: helperCall.mjs), else the first one in its before hooks
// (innermost describe first; the open records the hook), arguments followed to constants; else the
// first constant shaped { id, name, project } it references (a candidate only). Names come from
// the constant beside the GUID, or a project table. Pure.
import { GUID_PATTERN, resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { collect, firstMapped, propName } from './ast.mjs'
import { evaluate, exprText, memberValue, sourceOf } from './evaluate.mjs'
import { helperCall } from './helperCall.mjs'
import { projectNameByGuid } from './projects.mjs'

const OBJECT_KEYS = ['dossierId', 'documentId', 'objectId', 'reportId']
const MAX_REFERENCES = 400

const all = (reason) => ({ project: { name: unresolved(reason), guid: unresolved(reason) }, object: { name: unresolved(reason), guid: unresolved(reason) }, open: null })

const guidField = (program, val, expr) => {
  if (val.kind === 'unknown') return unresolved(`need ${expr} (${val.reason})`)
  if (val.kind !== 'lit' || typeof val.value !== 'string') return unresolved(`need ${expr}: not a string constant`)
  if (!GUID_PATTERN.test(val.value)) return unresolved(`need ${expr}: ${JSON.stringify(val.value)} is not a 32-hex GUID`)
  return resolved(val.value, sourceOf(program, val))
}

const nameBeside = (program, val, key, expr) => {
  const holder = val.kind === 'lit' ? val.holder : null
  const name = holder ? memberValue(program, holder.scope, holder, key) : null
  if (name?.kind === 'lit' && typeof name.value === 'string') return resolved(name.value, sourceOf(program, name))
  return unresolved(`need a ${key} beside ${expr}`)
}

const projectName = (program, val, guid, expr) => {
  const beside = val.kind === 'lit' && val.key === 'id' ? nameBeside(program, val, 'name', expr) : nameBeside(program, val, 'projectName', expr)
  if (beside.value !== undefined || !guid.value) return beside
  return projectNameByGuid(program, guid.value) ?? unresolved(`need a project constant with id ${guid.value} and a name`)
}

const pair = (program, projectVal, projectExpr, objectVal, objectExpr) => {
  const projectGuid = guidField(program, projectVal, projectExpr)
  const objectGuid = guidField(program, objectVal, objectExpr)
  return {
    project: { guid: projectGuid, name: projectName(program, projectVal, projectGuid, projectExpr) },
    object: { guid: objectGuid, name: objectGuid.value ? nameBeside(program, objectVal, 'name', objectExpr) : unresolved(objectGuid.unresolved) },
  }
}

const argProp = (program, scope, arg, keys) => {
  const base = evaluate(program, scope, arg)
  const argText = exprText(program, scope, arg)
  const key = keys.find((k) => !(memberValue(program, scope, base, k).missing)) ?? keys[0]
  const inline = arg.type === 'ObjectExpression' ? arg.properties.find((p) => p.key?.name === key)?.value : null
  return { val: memberValue(program, scope, base, key), expr: inline ? exprText(program, scope, inline) : `${argText}.${key}` }
}

const defaultProject = (program, shape) =>
  shape.projectDefault
    ? { kind: 'lit', value: shape.projectDefault.value, line: shape.projectDefault.line, module: shape.path, chain: null, key: null, holder: null }
    : { kind: 'unknown', reason: `${shape.method} has no default projectId` }

// A custom app (`openCustomAppById({ id })`, SPEC-hand-check F1 shape (a)): the app id is the object;
// the app/config URL names no project.
const fromConfigCall = ({ program }, { call, shape, scope }, open) => {
  const { keyed, index } = shape.idParam
  const arg = keyed ? call.arguments[0] : call.arguments[index]
  if (!arg) return { ...all(`need the id argument of ${open.method}`), open }
  const given = keyed ? argProp(program, scope, arg, [keyed]) : { val: evaluate(program, scope, arg), expr: exprText(program, scope, arg) }
  const guid = guidField(program, given.val, given.expr)
  const project = unresolved(`custom app path (${open.method}): the app/config URL names no project`)
  return { project: { name: project, guid: project }, object: { guid, name: unresolved(guid.value ? `custom app ${given.expr}: the script names no object name` : guid.unresolved) }, open }
}

// `open` records where the call is: `via` the local function the site called, `hook` the before hook,
// and the scope its arguments evaluate in (copySetup.mjs follows them to a runtime copy).
const openOf = ({ call, shape, scope, via, hook }) => ({
  method: propName(call.callee), line: call.loc.start.line, shape, call, scope, ...(via ? { via } : {}), ...(hook ? { hook } : {}),
})

const fromCall = (ctx, helper) => {
  const { program } = ctx
  const { call, shape, scope } = helper
  const open = openOf(helper)
  const { method } = open
  if (shape.kind === 'config') return fromConfigCall(ctx, helper, open)
  const [arg0, arg1] = call.arguments
  if (shape.kind === 'create') {
    const given = arg0 ? argProp(program, scope, arg0, ['projectId']) : { val: { missing: true } }
    const val = given.val.missing ? defaultProject(program, shape) : given.val
    const project = pair(program, val, given.expr ?? `${method} default projectId`, val, '').project
    const none = unresolved(`create-new path (${method}): no existing object`)
    return { project, object: { guid: none, name: none }, open }
  }
  if (shape.positional && arg1) {
    return { ...pair(program, evaluate(program, scope, arg0), exprText(program, scope, arg0), evaluate(program, scope, arg1), exprText(program, scope, arg1)), open }
  }
  if (!arg0) return { ...all(`need the argument of ${method}`), open }
  const p = argProp(program, scope, arg0, ['projectId'])
  if (shape.kind === 'unknown' && p.val.missing) {
    return { ...all(`need the project and object opened by ${method} (no app/ URL template for it in the page objects read; argument has no projectId)`), open }
  }
  const o = argProp(program, scope, arg0, OBJECT_KEYS)
  return { ...pair(program, p.val, p.expr, o.val, o.expr), open }
}

// The it block's open helper call, else the first in its before hooks (`hook`: its line and body).
const openHelper = (ctx) =>
  helperCall(ctx.program, { body: ctx.it.body, scope: ctx.scope }) ??
  firstMapped(ctx.hooks, (h) => {
    const found = helperCall(ctx.program, h)
    return found ? { ...found, hook: { line: h.body.loc.start.line, body: h.body } } : null
  })

const isReference = (n, anc) => {
  const parent = anc.at(-1)
  if (n.type !== 'Identifier' && n.type !== 'MemberExpression') return false
  if (parent?.type === 'MemberExpression' && parent.property === n && !parent.computed) return false
  return !(parent?.type === 'Property' && parent.key === n && !parent.computed)
}

const shaped = (ctx, node) => {
  const { program, scope } = ctx
  const val = evaluate(program, scope, node)
  if (val.kind !== 'obj') return null
  const id = memberValue(program, scope, val, 'id')
  const project = memberValue(program, scope, val, 'project')
  const projectId = project.kind === 'obj' ? memberValue(program, scope, project, 'id') : memberValue(program, scope, val, 'projectId')
  const isGuid = (v) => v.kind === 'lit' && GUID_PATTERN.test(String(v.value))
  if (!isGuid(id) || !isGuid(projectId)) return null
  const expr = exprText(program, scope, node)
  const projectBase = project.kind === 'obj' ? `${expr}.project` : `${expr}.projectId`
  return { ...pair(program, projectId, `${projectBase}.id`, id, `${expr}.id`), expr, projectBase }
}

// Where a candidate constant lives: `report.tutorialProject`, or `dossier3 at <spec>:L21`.
const SPEC_SOURCE = /^spec:([^@]+)@[0-9a-f]{8}:L(\d+)$/
const candidateLabel = (guid, base) => {
  if (guid.source.startsWith('constant:')) return guid.source.slice('constant:'.length).replace(/\.id$/, '')
  const m = SPEC_SOURCE.exec(guid.source)
  return m ? `${base} at ${m[1]}:L${m[2]}` : base
}

const candidateReason = (pairPart, base, what) => {
  const name = pairPart.name.value ?? 'no name'
  return `no open/edit helper call in the it block; first referenced constant: ${candidateLabel(pairPart.guid, base)} (${name}, ${pairPart.guid.value}) — not confirmed as ${what}`
}

// A constant referenced without an open helper is only a candidate: named in the reason, never a value.
/**
 * The constant shaped { id, name, project } the it block references whose ids are these GUIDs (a URL
 * the script built names them: urlOpen.mjs), as { project, object } Fields, or null.
 */
export const constantWithIds = (ctx, projectGuid, objectGuid) => {
  const same = (a, b) => String(a).toUpperCase() === String(b).toUpperCase()
  const refs = collect(ctx.it.body, isReference).slice(0, MAX_REFERENCES)
  const found = firstMapped(refs, (n) => {
    const p = shaped(ctx, n)
    return p && same(p.project.guid.value, projectGuid) && same(p.object.guid.value, objectGuid) ? p : null
  })
  return found ? { project: found.project, object: found.object } : null
}

const fromReference = (ctx) => {
  const refs = collect(ctx.it.body, isReference).slice(0, MAX_REFERENCES)
  const found = firstMapped(refs, (n) => shaped(ctx, n))
  if (!found) return null
  const objectReason = unresolved(candidateReason(found.object, found.expr, 'the opened object'))
  const projectReason = unresolved(candidateReason(found.project, found.projectBase, "the opened object's project"))
  return { object: { guid: objectReason, name: objectReason }, project: { guid: projectReason, name: projectReason } }
}

/** @returns {{ project: { name, guid }, object: { name, guid }, open: { method, line, shape, call, scope, via?, hook? } | null }} */
export const resolveObjects = (ctx) => {
  if (ctx.reason) return all(ctx.reason)
  const helper = openHelper(ctx)
  if (helper) return fromCall(ctx, helper)
  const ref = fromReference(ctx)
  if (ref) return { ...ref, open: null }
  return all(`need an open/edit helper call or a constant shaped { id, name, project } in the it block for [${ctx.tcId}]`)
}
