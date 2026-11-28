// ADR 0038: Codex roles carry no model version, only the effort for the
// source tier (or the source's own `effort:` pin). The model comes from the spawn call, the operator's Codex
// config, or the parent session.
const MODEL_CONFIG = Object.freeze({
  haiku: Object.freeze({ reasoningEffort: 'low' }),
  sonnet: Object.freeze({ reasoningEffort: 'medium' }),
  opus: Object.freeze({ reasoningEffort: 'high' }),
})

// Preserve the generic implementer role's exact model pin (ADR 0038).
export const PINNED_CODEX_ROLE_MODELS = Object.freeze({ implementer: 'gpt-5.6-sol' })

const NAME_RE = /^name:[ \t]*(.+?)[ \t]*$/m
const DESCRIPTION_RE = /^description:[ \t]*(.+?)[ \t]*$/m
const MODEL_RE = /^model:[ \t]*(.+?)[ \t]*$/m
const EFFORT_RE = /^effort:[ \t]*(.+?)[ \t]*$/m
const EFFORTS = Object.freeze(['low', 'medium', 'high'])
const ALLOWED_TOOLS_RE = /^allowed-tools:[ \t]*(.+?)[ \t]*$/m
const TOOL_ITEM_RE = /^  -[ \t]+(.+?)[ \t]*$/gm
const SAFE_NAME_RE = /^[A-Za-z0-9._-]+$/

export function parseClaudeAgent(source, fileName = '') {
  const frontmatter = frontmatterOf(source)
  const name = valueOf(NAME_RE, frontmatter)
  if (!name) throw new Error(`${fileName || 'agent definition'} declares no name`)
  assertSafeName(name)
  const model = valueOf(MODEL_RE, frontmatter)
  if (!model) throw new Error(`${fileName || name} declares no model`)

  const effort = valueOf(EFFORT_RE, frontmatter)

  return {
    name,
    description: valueOf(DESCRIPTION_RE, frontmatter) ?? `Codex migration of the ${name} Claude subagent role.`,
    model,
    ...(effort ? { effort } : {}),
    tools: toolsOf(frontmatter),
    body: bodyOf(source),
  }
}

export function convertClaudeAgent(agent) {
  assertSafeName(agent.name)
  const config = MODEL_CONFIG[agent.model]
  if (!config) throw new Error(`${agent.name} declares unsupported model ${agent.model}`)
  if (agent.effort && !EFFORTS.includes(agent.effort)) throw new Error(`${agent.name} declares unsupported effort ${agent.effort}`)

  const sandboxMode = sandboxFor(agent.tools)
  const converted = {
    name: agent.name,
    description: agent.description,
    ...(PINNED_CODEX_ROLE_MODELS[agent.name] ? { model: PINNED_CODEX_ROLE_MODELS[agent.name] } : {}),
    reasoningEffort: agent.effort ?? config.reasoningEffort,
    developerInstructions: instructionsFor(agent),
    ...(sandboxMode ? { sandboxMode } : {}),
  }
  return { ...converted, toml: tomlFor(converted) }
}

export const codexAgentFile = (name) => `${name}.toml`

function frontmatterOf(source) {
  const text = String(source ?? '')
  if (!text.startsWith('---\n')) return ''
  const end = text.indexOf('\n---', 4)
  return end === -1 ? '' : text.slice(4, end)
}

function bodyOf(source) {
  const text = String(source ?? '')
  const end = text.indexOf('\n---', 4)
  return (end === -1 ? text : text.slice(end + 4)).trim()
}

function valueOf(pattern, source) {
  const match = pattern.exec(source)
  return match ? match[1] : null
}

function assertSafeName(name) {
  if (!SAFE_NAME_RE.test(String(name ?? ''))) throw new Error(`agent declares unsafe name ${name}`)
}

function toolsOf(frontmatter) {
  if (/^tools:[ \t]*\[\][ \t]*$/m.test(frontmatter)) return []
  const allowed = valueOf(ALLOWED_TOOLS_RE, frontmatter)
  if (allowed) return allowed.split(',').map((tool) => tool.trim()).filter(Boolean)
  if (!/^tools:[ \t]*$/m.test(frontmatter)) return undefined
  return [...frontmatter.matchAll(TOOL_ITEM_RE)].map((match) => match[1])
}

function sandboxFor(tools) {
  if (!tools) return undefined
  if (tools.length === 0) return 'read-only'
  return tools.some((tool) => /^(Write|Edit|Bash)/.test(tool)) ? 'workspace-write' : 'read-only'
}

function instructionsFor({ tools, body }) {
  const adaptation = tools?.length === 0
    ? 'This is a response-only role. Do not call tools; return only the requested response.'
    : 'The source role\'s tool names describe capabilities, not Codex tool identifiers. Use only the Codex tools available to this session while preserving the task\'s output contract.'
  return `## Codex adaptation\n\n${adaptation}\n\n${String(body ?? '').trim()}`.trim()
}

function tomlFor({ name, description, model, reasoningEffort, sandboxMode, developerInstructions }) {
  const fields = [
    `name = ${JSON.stringify(name)}`,
    `description = ${JSON.stringify(description)}`,
    ...(model ? [`model = ${JSON.stringify(model)}`] : []),
    `model_reasoning_effort = ${JSON.stringify(reasoningEffort)}`,
    ...(sandboxMode ? [`sandbox_mode = ${JSON.stringify(sandboxMode)}`] : []),
    `developer_instructions = ${tomlInstructions(developerInstructions)}`,
  ]
  return `${fields.join('\n')}\n`
}

function tomlInstructions(value) {
  const instructions = String(value)
  return instructions.includes("'''")
    ? JSON.stringify(instructions)
    : `'''\n${instructions}\n'''`
}
