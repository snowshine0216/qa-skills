// The operator's jira-cli config, read for its custom field map (SPEC-actions F4 "Jira fields"): issue.fields.custom
// lists { name, key: customfield_N, schema: { datatype } } per field, as `jira init` wrote them. jira-cli itself cannot
// send a version-typed field, so `run.sh file` creates through REST and needs the id and datatype behind each
// jira-cli custom name. parseCustomFieldConfig is a pure reader of the YAML subset that file uses (block maps, block
// lists, plain / quoted scalars); no dependency. readCustomFieldConfig is the I/O edge (JIRA_CONFIG_FILE, else
// ~/.config/.jira/.config.yml, the path jira-cli and the jira-env loader use).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const CUSTOM_PATH = 'issue/fields/custom'
const LINE = /^( *)(- +)?([^\s:#'"][^:#]*?)\s*:(?:\s+(.*?))?\s*$/

const unquote = (raw) => {
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1).replaceAll("''", "'")
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) return raw.slice(1, -1).replace(/\\(.)/g, '$1')
  return raw
}

// { indent, item, key, value } of a `key: value` / `- key: value` line; null for blanks, comments and anything else.
const parseLine = (text) => {
  const m = LINE.exec(text)
  if (!m) return null
  const dash = m[2] ?? ''
  return { indent: m[1].length, item: dash !== '', keyIndent: m[1].length + dash.length, key: m[3], value: unquote(m[4] ?? '') }
}

const popTo = (stack, indent) => stack.filter((s) => s.indent < indent)
const pathOf = (stack) => stack.map((s) => s.key).join('/')

const ITEM_KEYS = { [`${CUSTOM_PATH}/-/name`]: 'name', [`${CUSTOM_PATH}/-/key`]: 'key', [`${CUSTOM_PATH}/-/schema/datatype`]: 'datatype' }

const withValue = (items, prop, value) => [...items.slice(0, -1), { ...items.at(-1), [prop]: value }]

// One line folded into { stack (open block keys with their indent), items }.
const step = ({ stack, items }, line) => {
  const listed = line.item ? popTo(stack, line.indent) : stack
  const opensItem = line.item && pathOf(listed) === CUSTOM_PATH
  const base = line.item ? [...listed, { indent: line.indent, key: '-' }] : listed
  const open = popTo(base, line.keyIndent)
  const nextItems = opensItem ? [...items, { name: null, key: null, datatype: null }] : items
  const path = `${pathOf(open)}/${line.key}`
  const prop = ITEM_KEYS[path]
  const recorded = prop && line.value !== '' ? withValue(nextItems, prop, line.value) : nextItems
  const nextStack = line.value === '' ? [...open, { indent: line.keyIndent, key: line.key }] : open
  return { stack: nextStack, items: recorded }
}

/** Pure: [{ name, key, datatype | null }] of issue.fields.custom, in file order (entries without name or key dropped). */
export const parseCustomFieldConfig = (text) =>
  text.split('\n').map(parseLine).filter(Boolean)
    .reduce(step, { stack: [], items: [] }).items
    .filter((f) => f.name !== null && f.key !== null)

/** Pure: the --custom name jira-cli matches a configured field by (name trimmed, lower-cased, spaces hyphenated). */
export const jiraFieldName = (name) => name.trim().toLowerCase().replaceAll(' ', '-')

export const jiraConfigPath = (env) => env.JIRA_CONFIG_FILE || join(env.HOME ?? '', '.config', '.jira', '.config.yml')

/** { ok: true, fields } | { ok: false, reason } naming the path (never its content). */
export const readCustomFieldConfig = async (env) => {
  const path = jiraConfigPath(env)
  try {
    return { ok: true, fields: parseCustomFieldConfig(await readFile(path, 'utf8')) }
  } catch {
    return { ok: false, reason: `jira-cli config not readable: ${path}` }
  }
}
