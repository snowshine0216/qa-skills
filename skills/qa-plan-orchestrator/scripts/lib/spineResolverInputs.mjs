// Feature-type routing evidence assembly + spine-resolver prompt for phase 2.5
// (ADR 0014, Task 4.5). Pure helpers first, thin I/O edges last — each < 20 lines.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getSkillRoot } from './workflowState.mjs'

// Pure: title/label token scan -> a LOW-confidence T3 pre-filled default.
// classifyFeatureType (featureTypeRouting.mjs) enforces this NEVER auto-decides
// on its own — it only seeds the operator/nag default (ADR 0014 T3).
export function buildKeywordSignal(title, labels = []) {
  const text = `${title || ''} ${(labels || []).join(' ')}`.toLowerCase()
  if (/\bparity\b|\bport\b|\breplicat/.test(text)) return { feature_type: 'parity-port', tokens: matchTokens(text, /\bparity\b|\bport\b|\breplicat\w*/g) }
  if (/\benhance\w*/.test(text)) return { feature_type: 'enhancement', tokens: matchTokens(text, /\benhance\w*/g) }
  if (/\bnew feature\b/.test(text)) return { feature_type: 'net-new', tokens: matchTokens(text, /\bnew feature\b/g) }
  return null
}

function matchTokens(text, re) {
  return [...new Set(text.match(re) || [])]
}

// Pure: extract typed Jira links from a `## Related Issue Links` section of
// jira_related_issues_<KEY>.md (`- <type>: <KEY>` lines). Absent/no-match -> []
// is the expected common case (BCIN-8337 has zero Jira links — ADR 0014).
const TYPED_LINK_RE = /^-\s*(replaces|clones|parity)\s*:\s*([A-Z][A-Z0-9]+-\d+)/gim

export function extractTypedJiraLinks(content) {
  const links = []
  for (const m of String(content || '').matchAll(TYPED_LINK_RE)) {
    links.push({ type: m[1].toLowerCase(), key: m[2] })
  }
  return links
}

// I/O: reads references/parity-map.json and returns the entry for featureId,
// or null when unmapped OR the file is unreadable/malformed (degraded, never
// throws — a parity-map miss is the expected common case, spec §5).
export async function readParityMapEntry(featureId) {
  try {
    const raw = await readFile(join(getSkillRoot(), 'references', 'parity-map.json'), 'utf8')
    const map = JSON.parse(raw)
    return (map.features && map.features[featureId]) || null
  } catch (err) {
    console.warn(`[phase2.5] references/parity-map.json unreadable (${err.message}) — treating as unmapped (degraded, not silent)`)
    return null
  }
}

async function readOptional(path) {
  try { return await readFile(path, 'utf8') } catch { return null }
}

// I/O: assembles the four routing-evidence inputs classifyFeatureType consumes.
// `interactive: false` — this orchestrator only ever runs headless (subprocess +
// SPAWN_MANIFEST handshake, no stdin prompt anywhere in this pipeline), so T3
// evidence must nag (type_unconfirmed), never prompt (ADR 0014 T3 / pin #5).
export async function readRoutingEvidence(featureId, runDir, task = {}, env = process.env) {
  const invocationDeclaration = String(env.FQPO_FEATURE_TYPE || task.raw_user_request_text || task.user_request_text || '').trim()
  const parityMapEntry = await readParityMapEntry(featureId)
  const relatedPath = join(runDir, 'context', `jira_related_issues_${featureId}.md`)
  const relatedContent = await readOptional(relatedPath)
  if (relatedContent == null) {
    console.warn(`[phase2.5] ${relatedPath} not found — typed-Jira-link evidence unavailable (degraded, not silent)`)
  }
  return {
    invocationDeclaration,
    parityMapEntry,
    typedJiraLinks: extractTypedJiraLinks(relatedContent),
    keywordSignal: buildKeywordSignal(task.feature_summary, task.jira_labels),
    interactive: false,
  }
}

// Edge: assembles the qa-spine-resolver agent task prompt. Names the routing
// decision (already made — the agent must NOT re-decide it, ADR 0014) and
// points at the context/reference inputs from Task 4.4's agent definition.
export function buildSpineResolverPrompt({ featureId, runDir, routing }) {
  const r = routing || {}
  return [
    `Resolve the coverage spine for ${featureId}.`,
    '',
    'Feature-type routing (already decided by the orchestrator — do NOT re-decide it):',
    `  feature_type: ${r.feature_type ?? '(unconfirmed)'}`,
    `  legacy_reference: ${r.legacy_reference ?? 'null'}`,
    `  source: ${r.source ?? 'unknown'} (tier ${r.tier ?? 'unknown'})`,
    `  evidence: ${r.evidence ?? 'none'}`,
    ...(r.type_unconfirmed ? ['  NOTE: type_unconfirmed — this is a low-confidence default; mark low-confidence dimensions unconfirmed with a reason.'] : []),
    '',
    'Inputs (read directly):',
    `  - ${join(runDir, 'context', `jira_issue_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `confluence_design_${featureId}.md`)}`,
    `  - ${join(getSkillRoot(), 'references', 'surface-coordinates.md')} (Surface-coordinate registry — select {token, modes, def} verbatim)`,
    `  - ${join(getSkillRoot(), 'references', 'interrogation-taxonomy.md')} (backstop axes/values)`,
    '',
    `Write coverage_spine.json (the schema is in your role definition) to: ${join(runDir, 'coverage_spine.json')}`,
  ].join('\n')
}
