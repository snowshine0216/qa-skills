// I/O at edge: read gap_findings.json, apply the pure transformer plan to the filesystem,
// aggregate dissent, write summary.md. AC-P2-8, AC-P2-9.
// Exit codes: 0 = success; 1 = every entry refused; 2 = schema errors.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname, resolve, sep } from 'node:path'
import { parse, serialize } from '../../../strategy-knowledge/scripts/lib/articleFrontmatter.mjs'
import { applyGapFindings } from './phase2Transformer.mjs'
import { buildSummary } from './summaryBuilder.mjs'

// Security: defense-in-depth boundary check. The pattern_id regex in
// phase2Transformer.mjs is the primary defense against LLM-driven path traversal;
// this asserts no arbitrary-fs-write can happen even if a bug upstream lets a
// hostile path through. Throws on any path that escapes the knowledge base.
export function assertPathWithinKnowledgeBase(absPath, knowledgeBaseAbs) {
  const resolvedTarget = resolve(absPath)
  const resolvedBase = resolve(knowledgeBaseAbs)
  const baseWithSep = resolvedBase.endsWith(sep) ? resolvedBase : resolvedBase + sep
  if (!resolvedTarget.startsWith(baseWithSep)) {
    throw new Error(`refusing to write outside knowledge base: ${absPath} (base=${knowledgeBaseAbs})`)
  }
}

export async function applyGapFindingsToFs({ findingsPath, paths, existing, repoRoot }) {
  const rawFindings = JSON.parse(readFileSync(findingsPath, 'utf8'))
  const now = new Date().toISOString()
  const runId = Math.random().toString(36).slice(2, 10)

  const plan = applyGapFindings(rawFindings, existing, now, runId)

  if (plan.errors.length > 0) {
    console.error(`Phase 2 schema errors: ${plan.errors.join('; ')}`)
    process.exitCode = 2
    return
  }

  let successCount = 0
  const knowledgeBaseAbs = join(repoRoot, 'knowledge', 'cross_functional')

  // Apply write_new entries
  for (const w of plan.writes) {
    if (w.refuseReason !== null) {
      console.warn(`Refused write for '${w.patternId}': ${w.refuseReason}`)
      continue
    }
    const absPath = join(repoRoot, w.path)
    assertPathWithinKnowledgeBase(absPath, knowledgeBaseAbs)
    mkdirSync(dirname(absPath), { recursive: true })
    writeFileSync(absPath, w.content)
    successCount++
  }

  // Apply append_source_evidence entries
  for (const a of plan.appends) {
    if (a.refuseReason !== null) {
      console.warn(`Refused append for '${a.patternId}': ${a.refuseReason}`)
      continue
    }
    const absPath = join(repoRoot, a.path)
    assertPathWithinKnowledgeBase(absPath, knowledgeBaseAbs)
    if (!existsSync(absPath)) {
      console.warn(`Skipping append for '${a.patternId}': article not found at ${absPath}`)
      continue
    }
    const existing_content = readFileSync(absPath, 'utf8')
    const { frontmatter, body } = parse(existing_content)
    if (!frontmatter) {
      console.warn(`Skipping append for '${a.patternId}': could not parse frontmatter`)
      continue
    }
    const currentVersion = typeof frontmatter.version === 'number' ? frontmatter.version : 1
    const sourceEvidence = Array.isArray(frontmatter.source_evidence)
      ? [...frontmatter.source_evidence, a.sourceEvidenceEntry]
      : [a.sourceEvidenceEntry]
    const updatedFm = {
      ...frontmatter,
      version: currentVersion + 1,
      source_evidence: sourceEvidence,
    }
    writeFileSync(absPath, serialize(updatedFm, body))
    successCount++
  }

  // Aggregate dissent from xf_audit_feedback.jsonl files
  const dissentAggregate = collectDissentAggregate(repoRoot)

  // Build and write summary
  const summary = buildSummary({
    issueKey: paths.issueKey,
    plan,
    nonGaps: rawFindings.non_gaps || [],
    dissentAggregate,
  })
  writeFileSync(join(paths.runDir, 'summary.md'), summary)

  const totalEntries = plan.writes.length + plan.appends.length
  if (totalEntries > 0 && successCount === 0) {
    console.error('Phase 2: every plan entry was refused')
    process.exitCode = 1
  }
}

export function collectDissentAggregate(repoRoot) {
  const qpoOutputDir = join(repoRoot, 'output', 'qa-plan-orchestrator')
  if (!existsSync(qpoOutputDir)) return []

  // Listing failure (EACCES on the dir, etc.) blocks the whole aggregation —
  // warn explicitly so a misconfiguration is visible to the operator.
  let entries
  try {
    entries = readdirSync(qpoOutputDir)
  } catch (err) {
    console.warn(`[gap-miner] dissent aggregation: cannot list ${qpoOutputDir}: ${err.message}`)
    return []
  }

  // Per-feature failures are isolated — a single unreadable file does not
  // poison the aggregation for other features. Each failure logs a warning so
  // the operator can investigate, then we move on.
  const aggregate = []
  for (const entry of entries) {
    const feedbackPath = join(qpoOutputDir, entry, 'xf_audit_feedback.jsonl')
    if (!existsSync(feedbackPath)) continue
    try {
      const lines = readFileSync(feedbackPath, 'utf8').split('\n').filter(Boolean)
      aggregate.push(...lines)
    } catch (err) {
      console.warn(`[gap-miner] dissent aggregation: cannot read ${feedbackPath}: ${err.message}`)
    }
  }
  return aggregate
}
