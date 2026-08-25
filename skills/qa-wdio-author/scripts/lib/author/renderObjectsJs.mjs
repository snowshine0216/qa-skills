// PURE: bind-map value → suite-local objects.js (ADR 0033, tickets 13/15).
import { typeForRole } from './objectTypes.mjs'

const OBJECT_ROLES = Object.freeze([
  'homeDashboard',
  'homeReport',
  'folderDocument',
  'folderReport',
])

const escapeJsString = (value) => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")

const quoted = (value) => `'${escapeJsString(value)}'`

const snapshotRole = (role) => ({
  id: String(role?.id ?? '').toUpperCase(),
  name: String(role?.name ?? ''),
})

const renderBlock = (name, lines) => [
  `export const ${name} = {`,
  ...lines.map((line) => `  ${line}`),
  '};',
].join('\n')

const renderProject = (project) => renderBlock('project', [
  `id: ${quoted(project.id)},`,
  `name: ${quoted(project.name)},`,
])

const renderObject = (role, object) => renderBlock(role, [
  `id: ${quoted(object.id)},`,
  `name: ${quoted(object.name)},`,
  'project,',
  `type: ${typeForRole(role)},`,
])

const renderFolderPath = (folderPath) =>
  `export const folderPath = [${folderPath.map(quoted).join(', ')}];`

export function renderObjectsJs(bindMap) {
  const project = snapshotRole(bindMap.project)
  const objects = OBJECT_ROLES.map((role) => snapshotRole(bindMap[role]))
  const folderPath = [...(bindMap.folderPath ?? [])].map((segment) => String(segment))
  return [
    renderProject(project),
    ...OBJECT_ROLES.map((role, index) => renderObject(role, objects[index])),
    renderFolderPath(folderPath),
  ].join('\n\n') + '\n'
}
