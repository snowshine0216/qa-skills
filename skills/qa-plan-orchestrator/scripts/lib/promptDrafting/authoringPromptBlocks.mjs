import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { extractDesignVocabulary } from './designVocabulary.mjs'
import { parseDraftScenarioEntries } from './draftScenarioEntries.mjs'

// Batch-5: split out of promptBuilders.mjs -- the phase4a/4b authoring-prompt
// supplementary blocks (banned-token warnings, design-contract invariants, fixture
// naming) plus the phase5a duplicate-gate scenario collector. Grouped together because
// buildPhaseTaskText and buildSinglePhaseReviewAgent both call into this whole set.

// Banned token *shapes* correspond to qaPlanValidators.mjs:36–48 (rejected at leaf-step
// depth ≥ 8), but the regexes here intentionally diverge from the validator's:
// - Validator uses /[a-z]+[A-Z][A-Za-z0-9]+/ as a SUBSTRING test (just needs to hit).
// - Extractor uses a whole-word shape that requires a lowercase→uppercase transition
//   anywhere inside the identifier. This captures the FULL identifier (supportMSTRFile,
//   ExpressionConstantPopup) instead of a validator-equivalent substring (ionConstant),
//   which is what the subagent needs to see in the "do not use verbatim" list.
// Tradeoff: misses identifiers glued to _ on both sides (e.g., _supportMSTRFile_) — rare
// in Jira/Confluence prose. If coverage gaps appear, widen both regex and fixture.
const BANNED_CAMEL_CASE_RE = /\b[A-Za-z][A-Za-z0-9]*[a-z][A-Z][A-Za-z0-9]*\b/g
const BANNED_ACRONYM_RE = /\b(API|DOM|CSS|SDK|XSS)\b/g
// Cap on how many banned-shaped identifiers are listed in the preventive
// "do not use verbatim" block. The previous cap of 12 silently truncated the
// list: feature contexts routinely carry 30+ implementation identifiers, so the
// ones past position 12 reached the draft un-warned and failed validateExecutableSteps.
// 60 covers realistic contexts while keeping the block to a few hundred bytes.
const FEATURE_TOKEN_CAP = 60

// Scan context artifacts + task.request_requirements for banned-shaped tokens so the
// subagent sees a concrete "do not use verbatim" list in-prompt. Best-effort: missing
// files and empty matches are fine — validators remain the source of truth.
//
// Design-vocabulary exclusion: tokens that appear inside backticks in
// design_contracts_<feature-id>.md are NOT banned at leaf depth — they are
// promoted to first-class model-state assertions. Subtract them from the
// banned set so the prompt does not give contradictory instructions ("do not
// use \`layoutMode\` verbatim" vs. "you must assert \`layoutMode\`").
export function collectFeatureScopedTokens(featureId, runDir, task) {
  const found = new Set()
  const scan = (text) => {
    if (!text) return
    for (const m of text.matchAll(BANNED_CAMEL_CASE_RE)) found.add(m[0])
    for (const m of text.matchAll(BANNED_ACRONYM_RE)) found.add(m[0])
  }
  const ctxCandidates = [
    `context/confluence_design_${featureId}.md`,
    `context/jira_issue_${featureId}.md`,
    `context/jira_related_issues_${featureId}.md`,
  ]
  for (const rel of ctxCandidates) {
    const abs = join(runDir, rel)
    if (existsSync(abs)) {
      try { scan(readFileSync(abs, 'utf8')) } catch { /* unreadable — skip */ }
    }
  }
  for (const req of Array.isArray(task?.request_requirements) ? task.request_requirements : []) {
    scan(typeof req === 'string' ? req : (req?.requirement ?? ''))
  }
  // Subtract design vocabulary so the banned list does not contradict the
  // design-vocabulary exemption in the Phase 4a prompt.
  const designContractsPath = join(runDir, `context/design_contracts_${featureId}.md`)
  if (existsSync(designContractsPath)) {
    try {
      const vocab = extractDesignVocabulary(readFileSync(designContractsPath, 'utf8'))
      for (const token of vocab) {
        found.delete(token)
        // Also strip any vocab-token that appears as a dotted-prefix substring.
        for (const candidate of [...found]) {
          if (candidate === token) found.delete(candidate)
        }
      }
    } catch { /* unreadable — leave the banned set as-is */ }
  }
  return [...found].slice(0, FEATURE_TOKEN_CAP)
}

export function formatFeatureScopedTokenBlock(tokens) {
  if (!tokens.length) return ''
  const bullets = tokens.map((t) => `- ${t}`).join('\n')
  return `

Do not use these identifiers verbatim in leaf steps (indent ≥ 8). Each one is either a camelCase identifier or an all-caps acronym the validator rejects at leaf depth. Translate each into plain user-observable language (feature name, dialog name, button label, or "the authentication token header" etc.):
${bullets}`
}

export const INVARIANT_ASSERTION_CAP = 60

// I/O: load the design-contract vocabulary tokens (backtick-wrapped identifiers
// in design_contracts_<feature-id>.md) so the authoring prompt can list them as
// must-assert invariants. Best-effort — a missing/unreadable file yields [].
export function collectDesignInvariants(featureId, runDir) {
  const designContractsPath = join(runDir, `context/design_contracts_${featureId}.md`)
  if (!existsSync(designContractsPath)) return []
  try {
    return [...extractDesignVocabulary(readFileSync(designContractsPath, 'utf8'))]
  } catch {
    return []
  }
}

// I/O: read and parse the input draft's scenario title/block pairs so
// buildPhase5aDescription (Task 3.4, spec §4 duplicate gate) can run the
// mechanical overlapRatio pre-pass over real scenarios without doing file
// I/O itself — mirrors the collectDesignInvariants I/O-at-the-edge pattern.
// Best-effort — a missing/unreadable/unparsed draft yields [].
// parseDraftScenarioEntries only strips a *trailing* <P\d+> tag (see
// stripPriorityTag in qaPlanValidators.mjs); scenario titles carry the tag
// as a *leading* token (`* <P1> Title`), so it survives into entry.title.
// Stripped here (display-only, for the duplicate-candidate prompt block)
// rather than in the shared parser, which other callers depend on as-is.
export function collectDraftScenariosForDuplicateGate(inputDraftPath) {
  if (!inputDraftPath || !existsSync(inputDraftPath)) return []
  try {
    const entries = parseDraftScenarioEntries(readFileSync(inputDraftPath, 'utf8'))
    return entries.map((entry) => ({ ...entry, title: entry.title.replace(/^<P\d+>\s*/i, '') }))
  } catch {
    return []
  }
}

// Positive counterpart to the banned-token block: the design-vocabulary exemption
// guidance tells the agent these tokens are permitted, but the recurring
// "Internal-state invariants missing from draft" advisory (BCVE-8234 #6 — e.g.
// `library` across phase4b/5a/6) showed the agent dropped specific tokens. Listing
// the exact tokens with an assert-verbatim instruction makes INTERNAL_MODEL_PARITY
// satisfiable on the first draft instead of resurfacing across phases.
export function formatInvariantAssertionBlock(tokens) {
  if (!tokens.length) return ''
  const bullets = tokens.slice(0, INVARIANT_ASSERTION_CAP).map((t) => `- \`${t}\``).join('\n')
  return `

DESIGN-CONTRACT INVARIANTS — assert each verbatim (post-validator INTERNAL_MODEL_PARITY; see references/coverage-completeness-lenses.md). Each identifier below is a design_contracts internal-state invariant. Each MUST appear verbatim in at least one leaf assertion of this draft; if a token cannot be a verification leaf, add a leaf describing its observable effect. Put design-vocabulary tokens such as \`msDynamicUCAffectedViews\` on an indent-4 subcategory heading (\`- Execution round and <token>\`). Never put them on a \`* <P?>\` scenario-title line (indent-8). \`validateExecutableSteps\` treats that line as an action step. Do not paraphrase these away — the draft fails the internal-state-invariant check when any is missing:
${bullets}`
}

// Dead-fixture advisories (BCVE-8234 #7 — 14 per run) come from scenarios that
// describe fixtures in prose instead of naming them. A declared fixture whose name
// never appears verbatim is stripped and never reaches the dependency classifier.
export const FIXTURE_NAMING_BLOCK = `

FIXTURE NAMING — reference declared fixtures by their exact name. Every fixture row you declare in \`## Pre-Requisites\` (Form A) MUST be referenced by its exact declared name (e.g. \`RPT_BasicGrid\`, \`USR_Owner\`, \`LOC_English\`) in at least one scenario leaf that consumes it. A declared fixture that no scenario names verbatim is flagged as a dead fixture, stripped from the plan, and never emitted for creation by the dependency classifier. When several scenarios share a fixture, name it verbatim in each. Reserve role-language for objects you did NOT declare in \`## Pre-Requisites\`.

FIXTURE CAPABILITIES — bind shape-dependent scenarios to a fixture that declares the shape. A scenario whose outcome depends on an axis or layout having enough members (reorder, move-before, move-after, swap) MUST carry a \`Requires fixture capabilities:\` line (e.g. \`Requires fixture capabilities: column-axis; axis-cardinality>=2\`) AND reference, verbatim, a fixture whose \`Provides fixture capabilities:\` line satisfies it. A requirement satisfied only by prose — a fixture that declares nothing — is a validation failure, and a reorder assertion over a fixture that declares \`axis-cardinality=1\` is vacuous and also fails. These annotation lines are metadata, never executable steps.`
