// I/O at edge: read gap_findings.json, apply the pure transformer plan to the filesystem,
// aggregate dissent, write summary.md. AC-P2-8, AC-P2-9.
// Exit codes: 0 = success; 1 = every entry refused; 2 = schema errors.
import { readFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { writeFileAtomicSync } from '../../../../lib/json-io.mjs'
import { join, dirname, resolve, sep } from 'node:path'
import { parse, serialize } from '../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs'
import { normalizeTargetCategory } from '../../../strategy-knowledge/scripts/lib/xf-reservoir/xfArticleFrontmatter.mjs'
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

// Authoring-time guard (spec §2 bugfix 2): reject an article whose target_category
// is not on the canonical list BEFORE it is written, so a poisoned article never
// reaches the reservoir. Reuses the one source of truth in xfArticleFrontmatter.
export function validateWriteTargetCategory(content) {
  const { frontmatter } = parse(content)
  if (!frontmatter) return 'could not parse frontmatter'
  return normalizeTargetCategory(frontmatter.target_category).error
}

// --- Source-evidence dedup (AC-1', AC-4', AC-5') ---
// Why this is string-based: articleFrontmatter.parse splits inline-array YAML on
// commas and treats each element as a scalar string. An object written by today's
// append path serializes via String(obj) -> "[object Object]" and re-parses as that
// literal string on the next read. So dedup compares serialized strings, not parsed
// objects. See CONTEXT.md term "Source evidence" and grill Q1.
//
// serializeEvidenceCandidate produces the PARSED form, not the on-disk YAML form.
// After a serialize → write → read → parse round-trip:
//   - serialize writes: "[object Object]" (quoted, because brackets trigger needsQuoting)
//   - parse reads that token, calls unquote, strips the surrounding double-quotes
//   - result in the parsed array: "[object Object]" without surrounding quotes
// Therefore the comparison value is simply String(candidate).
function serializeEvidenceCandidate(candidate) {
  return String(candidate)
}

/**
 * Decide how to handle a source-evidence candidate given the existing entries.
 *
 * Pure function. AC-1' (exact serialized-string match → noop) runs first; AC-4'
 * (best-effort substring scan for feature= and plan_file= tokens → conflict) runs
 * only on miss. AC-5' (template strings with neither token → append) is the fallthrough.
 *
 * @param {string[]} existingArray - frontmatter.source_evidence after parse (every entry is a string).
 * @param {{feature?: string, plan_file?: string, defect_keys?: string[], gap_observation?: string}} candidate
 * @returns {{decision: 'append'} | {decision: 'noop'} | {decision: 'conflict', conflictIndex: number}}
 */
export function classifyEvidenceAgainstExisting(existingArray, candidate) {
  const serialized = serializeEvidenceCandidate(candidate)

  // AC-1': exact-match noop. First hit wins.
  for (const entry of existingArray) {
    if (entry === serialized) return { decision: 'noop' }
  }

  // AC-4': best-effort substring scan. Skip if either token would be empty.
  const feature = candidate && candidate.feature
  const planFile = candidate && candidate.plan_file
  if (!feature || !planFile) return { decision: 'append' }

  const featureToken = `feature=${feature}`
  const planFileToken = `plan_file=${planFile}`
  for (let i = 0; i < existingArray.length; i++) {
    const entry = existingArray[i]
    if (typeof entry !== 'string') continue
    if (entry.includes(featureToken) && entry.includes(planFileToken)) {
      return { decision: 'conflict', conflictIndex: i }
    }
  }

  return { decision: 'append' }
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

  // Authoring-time guard (spec §2 bugfix 2, continued): annotate refuseReason for
  // any write_new entry whose target_category fails validateWriteTargetCategory,
  // so the refusal is visible to summaryBuilder.mjs — which classifies
  // emitted-vs-refused purely off w.refuseReason (null = emitted) — instead of
  // being a silent `continue` that leaves refuseReason: null and gets counted
  // as emitted. Non-mutating: phase2Transformer.mjs owns plan.writes and this
  // file must not mutate its output, so this maps to a new array instead of
  // assigning onto the existing entries.
  const writesWithTargetCategoryRefusals = plan.writes.map((w) => {
    if (w.refuseReason !== null) return w
    const tcError = validateWriteTargetCategory(w.content)
    return tcError ? { ...w, refuseReason: `target_category: ${tcError}` } : w
  })

  let successCount = 0
  const skippedUnparseable = []
  const knowledgeBaseAbs = join(repoRoot, 'knowledge', 'cross_functional')

  // Apply write_new entries
  for (const w of writesWithTargetCategoryRefusals) {
    if (w.refuseReason !== null) {
      console.warn(`Refused write for '${w.patternId}': ${w.refuseReason}`)
      continue
    }
    const absPath = join(repoRoot, w.path)
    assertPathWithinKnowledgeBase(absPath, knowledgeBaseAbs)
    mkdirSync(dirname(absPath), { recursive: true })
    writeFileAtomicSync(absPath, w.content)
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
      skippedUnparseable.push({ patternId: a.patternId, path: absPath })
      continue
    }
    const existingEvidence = Array.isArray(frontmatter.source_evidence)
      ? frontmatter.source_evidence
      : []
    const decision = classifyEvidenceAgainstExisting(existingEvidence, a.sourceEvidenceEntry)

    if (decision.decision === 'noop') {
      // AC-1', AC-2, AC-7: byte-identical resume — no array growth, no version bump, no write.
      // AC-3 option (a): bump successCount so a fully-resumed run does not trip the exit-1 guard.
      successCount++
      continue
    }
    if (decision.decision === 'conflict') {
      // AC-4': same (feature, plan_file) tokens but different content. Warn-and-skip.
      console.warn(
        `Conflict for '${a.patternId}': existing source_evidence row with (feature='${a.sourceEvidenceEntry.feature}', plan_file='${a.sourceEvidenceEntry.plan_file}') has different content from incoming entry; skipping append.`,
      )
      successCount++
      continue
    }

    // decision.decision === 'append'
    const currentVersion = typeof frontmatter.version === 'number' ? frontmatter.version : 1
    const sourceEvidence = [...existingEvidence, a.sourceEvidenceEntry]
    const updatedFm = {
      ...frontmatter,
      version: currentVersion + 1,
      source_evidence: sourceEvidence,
    }
    writeFileAtomicSync(absPath, serialize(updatedFm, body))
    successCount++
  }

  // Aggregate dissent from xf_audit_feedback.jsonl files
  const dissentAggregate = collectDissentAggregate(repoRoot)

  // Build and write summary
  const summary = buildSummary({
    issueKey: paths.issueKey,
    plan: { ...plan, writes: writesWithTargetCategoryRefusals },
    nonGaps: rawFindings.non_gaps || [],
    dissentAggregate,
    skippedUnparseable,
  })
  writeFileAtomicSync(join(paths.runDir, 'summary.md'), summary)

  const totalEntries = writesWithTargetCategoryRefusals.length + plan.appends.length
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
