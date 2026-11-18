// Project table: top-level project constants (`export const tutorialProject = { id, name }`)
// in the saved modules, looked up by GUID. Pure.
import { resolved } from '../../../../../../../lib/qa-review/index.mjs'
import { keyName, stringValue } from './ast.mjs'
import { sourceOf } from './evaluate.mjs'

const PROJECT_NAME = /project/i

const literalProp = (obj, key) => obj.properties.find((p) => p.type === 'Property' && keyName(p) === key)?.value ?? null

const projectEntries = (mod) =>
  mod.ast.body
    .filter((s) => s.type === 'ExportNamedDeclaration' && s.declaration?.type === 'VariableDeclaration')
    .flatMap((s) => s.declaration.declarations)
    .filter((d) => d.id.type === 'Identifier' && PROJECT_NAME.test(d.id.name) && d.init?.type === 'ObjectExpression')
    .map((d) => ({ name: d.id.name, id: stringValue(literalProp(d.init, 'id')), nameNode: literalProp(d.init, 'name'), module: mod.path }))
    .filter((e) => e.id && stringValue(e.nameNode) !== null)

/** Field for the project name with this GUID, or null when no project constant has it. */
export const projectNameByGuid = (program, guid) => {
  const entry = [...program.modules.values()]
    .filter((m) => m.ast)
    .flatMap(projectEntries)
    .find((e) => e.id.toUpperCase() === String(guid).toUpperCase())
  if (!entry) return null
  const lit = { kind: 'lit', value: stringValue(entry.nameNode), line: entry.nameNode.loc.start.line, module: entry.module, chain: [entry.name, 'name'] }
  return resolved(lit.value, sourceOf(program, lit))
}
