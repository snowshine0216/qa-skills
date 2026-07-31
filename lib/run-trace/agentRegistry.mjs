// Agent definition registry — manifest `openclaw.agentName` -> `.agent.md`
// `model:`. I/O boundary (reads the agent definitions), not pure.
//
// This is the ONLY sanctioned source for an llm record's `model`. Plan decision
// 7 deletes subagent receipts: letting an LLM report its own model would make an
// LLM the authoritative source for a dashboard field, and coverage would then
// vary by which agent ran rather than by anything real. Deriving it in code from
// a file in the repo is checkable, offline, and the same answer every time.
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
export const CODEX_MODEL_FAMILY_ALIASES = Object.freeze(['gpt-5.6-terra', 'gpt-5.6-sol'])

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
 * `{ model, modelSource }` for one manifest `agentName`. Never throws.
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
