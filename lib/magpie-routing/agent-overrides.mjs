// Builds the `claude --agents` JSON that routes subagents to Magpie groups.
// Each routed agent is its .claude/agents/<name>.agent.md definition with only
// `model` replaced (an `effort` pin is kept). A same-named --agents entry overrides the project file
// (proven in the V2 Task 1 spike), so prompt and tools stay identical.

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/
const KNOWN_KEYS = ['name', 'description', 'model', 'effort', 'tools']
const SCALAR = /^([A-Za-z][\w-]*):(?: (.*))?$/
const LIST_ITEM = /^ {2}- (.+)$/

// Agent frontmatter uses only `key: value` scalars and `key:` followed by
// `  - item` lists. Anything else is rejected rather than guessed at.
function addLine(fields, line) {
  const item = LIST_ITEM.exec(line)
  if (item) {
    const [key, list] = fields.at(-1) ?? []
    if (!Array.isArray(list)) throw new Error(`Unsupported agent frontmatter line "${line}"`)
    return [...fields.slice(0, -1), [key, [...list, item[1]]]]
  }
  const scalar = SCALAR.exec(line)
  if (!scalar) throw new Error(`Unsupported agent frontmatter line "${line}"`)
  return [...fields, [scalar[1], scalar[2] === undefined ? [] : scalar[2]]]
}

function parseFields(text) {
  return Object.fromEntries(text.split('\n').filter((line) => line.trim()).reduce(addLine, []))
}

function readFrontmatter(text) {
  const match = FRONTMATTER.exec(text.replace(/\r\n/g, '\n'))
  if (!match) throw new Error('Agent file has no frontmatter')
  return { fields: parseFields(match[1]), body: match[2] }
}

function requireKnownKeys(fields) {
  const unknown = Object.keys(fields).find((key) => !KNOWN_KEYS.includes(key))
  if (unknown) throw new Error(`Unsupported agent frontmatter key "${unknown}"`)
}

function requireField(value, label) {
  if (!value) throw new Error(`Agent file missing ${label}`)
  return value
}

export function parseAgentFile(text) {
  const { fields, body } = readFrontmatter(text)
  requireKnownKeys(fields)
  const prompt = body.replace(/^\n+/, '')
  return {
    name: requireField(fields.name, 'name'),
    description: requireField(fields.description, 'description'),
    model: fields.model,
    ...(fields.effort ? { effort: fields.effort } : {}),
    ...(Array.isArray(fields.tools) && fields.tools.length > 0 ? { tools: fields.tools } : {}),
    prompt: requireField(prompt.trim() && prompt, 'prompt'),
  }
}

function overrideFor({ agent, group }, readAgentFile) {
  const { name, model, ...definition } = parseAgentFile(readAgentFile(agent))
  if (name !== agent) throw new Error(`Agent file for "${agent}" is named "${name}"`)
  return [agent, { ...definition, model: group }]
}

export function buildAgentOverrides({ routes, readAgentFile }) {
  return Object.fromEntries(routes.map((route) => overrideFor(route, readAgentFile)))
}
