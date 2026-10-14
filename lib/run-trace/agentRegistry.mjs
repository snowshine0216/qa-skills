// Runtime model provenance. A parent-attested dispatch receipt is authoritative
// for a native call; a runtime-specific profile is the fallback. The child
// response is never accepted as a model source.
//
// WHICH DIRECTORY IS AUTHORITATIVE. Per CLAUDE.md the definition is authored at
// `.github/agents/<name>.agent.md` and MIRRORED to `.claude/agents/`, and which
// one the runtime actually consults depends on SUBAGENT_RUNTIME (copilot ->
// .github, claude -> .claude). Today they agree for every agent in this repo.
// The registry still reads BOTH, because the moment they drift the answer stops
// being knowable from static files: node does not observe the dispatch, so
// preferring one directory would render a coin flip as a fact. Disagreement is
// therefore reported as `conflicted` + an unmeasurable model naming both values,
// which is a bug report a reader can act on.
//
// The declared string is reported VERBATIM. The values are inconsistent in form
// today ("sonnet" next to "claude-sonnet-4-6"); normalizing them would put a
// model id on the dashboard that no file anywhere declares.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dispatchOf } from '../dispatchEnvelope.mjs'
import { measured, unmeasurable } from './schema.mjs'

/** The definition, per CLAUDE.md's "Spawn Subagent Pattern". */
export const PRIMARY_AGENT_DIR = '.github/agents'
/** The mirror, so Claude Code can discover the same agent. */
export const MIRROR_AGENT_DIR = '.claude/agents'
/** Native Codex custom-agent definitions. They are additive, not a Claude mirror. */
export const CODEX_AGENT_DIR = '.codex/agents'

export const AGENT_DIRS = Object.freeze([PRIMARY_AGENT_DIR, MIRROR_AGENT_DIR])

/**
 * The model FAMILY aliases a definition may declare.
 *
 * A dated id ("claude-sonnet-4-6") records the week a definition was written,
 * so two runs a snapshot apart report different models for identical work and
 * nothing downstream can tell a real tier change from a calendar one. An alias
 * names the tier, which is the thing a cost or quality comparison is about.
 * agentIdentity.mjs refuses anything outside this list at dispatch time.
 */
export const MODEL_FAMILY_ALIASES = Object.freeze(['haiku', 'sonnet', 'opus'])
/**
 * ADR 0038: Codex roles are version-free. A Codex model is accepted by FAMILY
 * from a parent-attested receipt: any `gpt-<version>-sol` or
 * `gpt-<version>-luna`. Terra is deprecated and rejected.
 */
export const CODEX_MODEL_FAMILIES = Object.freeze(['sol', 'luna'])
const CODEX_MODEL_RE = /^gpt-\d+(?:\.\d+)*-([a-z]+)$/

/** `'sol' | 'luna'` for an accepted Codex model, otherwise null. */
export function codexModelFamily(model) {
  const match = CODEX_MODEL_RE.exec(String(model ?? '').trim())
  return match && CODEX_MODEL_FAMILIES.includes(match[1]) ? match[1] : null
}

/** True for any gpt-<version>-<family> slug, accepted or not (e.g. terra). */
const looksLikeCodexModel = (model) => CODEX_MODEL_RE.test(String(model ?? '').trim())
const isTerraModel = (model) => CODEX_MODEL_RE.exec(String(model ?? '').trim())?.[1] === 'terra'
export const GROK_MODEL_FAMILY_ALIASES = Object.freeze(['grok-4.5', 'grok-4.6'])

export const dispatchReceiptPath = (outputPath) => `${outputPath}.dispatch-receipt.json`

function withReceiptPathOnRequest(request) {
  const envelope = dispatchOf(request)
  const args = envelope.args
  if (!args || typeof args.output_file !== 'string' || !args.output_file.trim()) return request
  if (typeof args.dispatch_receipt_path === 'string' && args.dispatch_receipt_path.trim()) return request
  const nextEnvelope = {
    ...envelope,
    args: { ...args, dispatch_receipt_path: dispatchReceiptPath(args.output_file) },
  }
  return { ...request, dispatch: nextEnvelope }
}

/** Pure: opt every identifiable manifest request into parent-attested receipts. */
export function withDispatchReceiptPaths(manifest = {}) {
  const requests = Array.isArray(manifest?.requests) ? manifest.requests : []
  return { ...manifest, requests: requests.map(withReceiptPathOnRequest) }
}

// The checkout that is RUNNING, not the main worktree root: a worktree dispatches
// the agent definitions it has on disk, and those are the ones that served the call.
const DEFAULT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

// The sentinel for "this file exists and declares nothing". Distinct from every
// possible model string, so a declared/silent split counts as a disagreement.
const INHERITED = Symbol('inherited')

const FRONTMATTER_MODEL_RE = /^model:[ \t]*(\S.*?)[ \t]*$/m
const TOML_MODEL_RE = /^model[ \t]*=[ \t]*"([^"]+)"[ \t]*$/m

/**
 * Pure: the `model:` string an `.agent.md` declares, or null.
 *
 * Scoped to the frontmatter block so a prose mention of `model:` in the agent's
 * own instructions cannot be mistaken for a declaration.
 */
export function parseDeclaredModel(text) {
  const source = String(text ?? '')
  const match = FRONTMATTER_MODEL_RE.exec(frontmatterOf(source))
  return match ? match[1] : null
}

/** Pure: the `model = "..."` string a native Codex agent declares, or null. */
export function parseCodexDeclaredModel(text) {
  const match = TOML_MODEL_RE.exec(String(text ?? ''))
  return match ? match[1] : null
}

function frontmatterOf(source) {
  if (!source.startsWith('---')) return ''
  const end = source.indexOf('\n---', 3)
  return end === -1 ? source : source.slice(0, end)
}

// A name that is not a bare filename is not an agent name. `readFileSync` on a
// directory throws, and an unreadable definition must degrade, never break a run.
function readDefinition(repoRoot, dir, agentName) {
  if (!/^[A-Za-z0-9._-]+$/.test(agentName)) return null
  try {
    return readFileSync(join(repoRoot, dir, `${agentName}.agent.md`), 'utf8')
  } catch {
    return null
  }
}

function readCodexDefinition(repoRoot, agentName) {
  if (!/^[A-Za-z0-9._-]+$/.test(agentName)) return null
  try {
    return readFileSync(join(repoRoot, CODEX_AGENT_DIR, `${agentName}.toml`), 'utf8')
  } catch {
    return null
  }
}

/**
 * The declared Codex model for one named custom agent, if its profile exists.
 * This is separate from `collectAgentDeclarations`: the latter remains the
 * strict two-runtime gate for the existing Copilot/Claude dispatch contract.
 */
export function collectCodexAgentDeclaration(agentName, { repoRoot = DEFAULT_REPO_ROOT } = {}) {
  const name = String(agentName ?? '').trim()
  const text = readCodexDefinition(repoRoot, name)
  return {
    dir: CODEX_AGENT_DIR,
    present: text !== null,
    model: text === null ? null : parseCodexDeclaredModel(text),
  }
}

function readDispatchReceipt(outputPath) {
  try {
    return { status: 'present', value: JSON.parse(readFileSync(dispatchReceiptPath(outputPath), 'utf8')) }
  } catch (error) {
    return error?.code === 'ENOENT'
      ? { status: 'missing', value: null }
      : { status: 'invalid', value: null, warning: `dispatch receipt is not valid JSON: ${error.message}` }
  }
}

function validateDispatchReceipt(receipt, call) {
  const required = ['runtime', 'agent_id', 'agent_type', 'model', 'model_source', 'dispatched_at', 'output_path']
  if (receipt?.schema_version !== 1) return 'dispatch receipt schema_version must be 1'
  const absent = required.find((key) => typeof receipt?.[key] !== 'string' || receipt[key].trim() === '')
  if (absent) return `dispatch receipt ${absent} must be a non-empty string`
  if (receipt.agent_id !== call.agentId) return 'dispatch receipt agent_id does not match the manifest label'
  if (receipt.agent_type !== (call.agentName || 'default')) return 'dispatch receipt agent_type does not match the manifest agent'
  if (receipt.output_path !== call.outputPath) return 'dispatch receipt output_path does not match the manifest output'
  if (receipt.model_source !== 'parent_attested_runtime') return 'dispatch receipt must be parent-attested, not self-authored'
  if (!['codex', 'claude', 'copilot', 'grok'].includes(receipt.runtime)) return 'dispatch receipt runtime must name a supported runtime'
  if (/^unknown$/i.test(receipt.model)) return 'dispatch receipt model must name the actual model, not unknown'
  if (receipt.runtime !== 'codex' && looksLikeCodexModel(receipt.model)) {
    return 'dispatch receipt runtime does not match the Codex model family'
  }
  if (receipt.runtime === 'codex' && isTerraModel(receipt.model)) {
    return 'dispatch receipt names a terra model; terra is deprecated (ADR 0038)'
  }
  if (receipt.runtime === 'codex' && !codexModelFamily(receipt.model)) {
    return 'dispatch receipt model must be a gpt-<version>-sol or gpt-<version>-luna Codex model'
  }
  if (receipt.runtime === 'grok' && !GROK_MODEL_FAMILY_ALIASES.includes(receipt.model)) {
    return 'dispatch receipt model must match a configured Grok model'
  }
  if (call.runtime && receipt.runtime !== call.runtime) return 'dispatch receipt runtime does not match the requested runtime'
  if (!Number.isFinite(Date.parse(receipt.dispatched_at))) return 'dispatch receipt dispatched_at is not an ISO timestamp'
  return null
}

function runtimeDeclaration(agentName, runtime, repoRoot) {
  if (runtime === 'codex') {
    // ADR 0038: Codex roles declare no model, so a role file is never a
    // measurement source. Without a receipt the dispatch is unmeasurable.
    return {
      modelSource: 'unknown_codex_profile',
      model: unmeasurable(`Codex roles are version-free; no parent-attested dispatch receipt for ${agentName || '<unnamed>'}`),
    }
  }
  if (runtime === 'claude' || runtime === 'copilot') {
    const declared = resolveAgentModel(agentName, { repoRoot })
    return declared.modelSource === 'declared'
      ? { modelSource: `declared_${runtime}_profile`, model: declared.model }
      : { modelSource: `unknown_${runtime}_profile`, model: declared.model }
  }
  if (runtime === 'grok') {
    return {
      modelSource: 'unknown_grok_session',
      model: unmeasurable('Grok inherits the parent session model, which is unmeasurable without a parent-attested dispatch receipt'),
    }
  }
  return {
    modelSource: 'unknown_runtime',
    model: unmeasurable('subagent runtime was not attested, so no runtime-specific model profile can be selected'),
  }
}

/** Receipt -> runtime declaration -> honest unknown. Never trusts an agent-authored model claim. */
export async function resolveRuntimeAgentModel(call = {}) {
  const receipt = readDispatchReceipt(call.outputPath)
  const fallback = runtimeDeclaration(call.agentName, call.runtime, call.repoRoot ?? DEFAULT_REPO_ROOT)
  if (receipt.status === 'missing') return { ...fallback, receiptStatus: 'missing', warning: null }
  if (receipt.status === 'invalid') return { ...fallback, receiptStatus: 'invalid', warning: receipt.warning }
  const warning = validateDispatchReceipt(receipt.value, call)
  if (warning) return { ...fallback, receiptStatus: 'invalid', warning }
  return {
    modelSource: 'dispatch_receipt',
    model: measured(receipt.value.model),
    receiptStatus: 'validated',
    warning: null,
    runtime: receipt.value.runtime,
    ...(receipt.value.runtime === 'codex' ? { modelFamily: codexModelFamily(receipt.value.model) } : {}),
    profileDigestStatus: typeof receipt.value.profile_digest === 'string' && receipt.value.profile_digest.trim()
      ? 'recorded'
      : 'unavailable',
  }
}

// One entry per agent directory, present or not. The absent ones are kept here
// (and dropped by declarationsFor below) because the dispatch gate needs to name
// WHICH directory a definition failed to mirror to, not merely that a count was
// short.
function readDeclarations(repoRoot, agentName) {
  return AGENT_DIRS.map((dir) => {
    const text = readDefinition(repoRoot, dir, agentName)
    return {
      dir,
      present: text !== null,
      model: text === null ? null : parseDeclaredModel(text) ?? INHERITED,
    }
  })
}

function declarationsFor(repoRoot, agentName) {
  return readDeclarations(repoRoot, agentName)
    .filter((entry) => entry.present)
    .map(({ dir, model }) => ({ dir, model }))
}

/**
 * `[{ dir, present, model }]` for one agentName — the input agentIdentity.mjs's
 * pure `classifyAgentIdentity` classifies.
 *
 * `model` is `null` both when the file is absent and when it is present and
 * silent; `present` is what tells those apart. The INHERITED sentinel stays
 * private to this module, so callers get plain JSON-shaped values.
 */
export function collectAgentDeclarations(agentName, { repoRoot = DEFAULT_REPO_ROOT } = {}) {
  const name = String(agentName ?? '').trim()
  if (!name) return AGENT_DIRS.map((dir) => ({ dir, present: false, model: null }))
  return readDeclarations(repoRoot, name)
    .map(({ dir, present, model }) => ({ dir, present, model: model === INHERITED ? null : model }))
}

function describeDisagreement(agentName, found) {
  const parts = found.map(({ dir, model }) => (
    model === INHERITED
      ? `${dir}/${agentName}.agent.md declares no model`
      : `${dir}/${agentName}.agent.md declares "${model}"`
  ))
  return `agent definitions disagree (${parts.join('; ')}); which one served the call ` +
    'depends on SUBAGENT_RUNTIME and the dispatch happens outside this process'
}

const NOT_FOUND = (agentName) =>
  `no agent definition found for "${agentName}" at ${AGENT_DIRS.map((dir) => `${dir}/${agentName}.agent.md`).join(' or ')}`

const NO_NAME =
  'no agentName on the manifest, so there is no agent definition to derive a declared model from'

const INHERITS = (agentName) =>
  `${agentName}.agent.md declares no \`model:\`, so the subagent inherits the dispatching ` +
  'session\'s model, which node cannot observe'

/**
 * Legacy `{ model, modelSource }` for one manifest `agentName`. Never throws.
 *
 * `modelSource` is one of five COMPUTED tags — no branch guesses, and every
 * non-`declared` outcome carries a reason on `model` rather than a blank:
 *
 *   declared    a definition declares `model:`; the value is that string
 *   inherited   the definition exists and is silent; the parent's model ran
 *   conflicted  the definition and its mirror disagree; unknowable from here
 *   unresolved  an agentName with no definition file in either directory
 *   unnamed     the manifest carried no agentName at all
 */
export function resolveAgentModel(agentName, { repoRoot = DEFAULT_REPO_ROOT } = {}) {
  const name = String(agentName ?? '').trim()
  if (!name) return { modelSource: 'unnamed', model: unmeasurable(NO_NAME) }

  const found = declarationsFor(repoRoot, name)
  if (found.length === 0) return { modelSource: 'unresolved', model: unmeasurable(NOT_FOUND(name)) }

  const distinct = new Set(found.map((entry) => entry.model))
  if (distinct.size > 1) {
    return { modelSource: 'conflicted', model: unmeasurable(describeDisagreement(name, found)) }
  }

  const [only] = distinct
  return only === INHERITED
    ? { modelSource: 'inherited', model: unmeasurable(INHERITS(name)) }
    : { modelSource: 'declared', model: measured(only) }
}
