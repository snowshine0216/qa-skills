// Pure: transform gap_findings.json into a write/append plan.
// AC-P2-1..9. Returns { writes, appends, errors }.
// AC-X-5: does NOT reference planPath/defectsPath (those are Phase 0/1 concerns).
// AC-X-7: never mutates input findings or existing; uses spread for new objects.
// TODO(future): shared knowledge lib — phase2Transformer imports articleFrontmatter
//   via relative path from strategy-knowledge. When a shared lib is extracted,
//   update this import.
import { serialize } from '../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs'
import { join, basename } from 'node:path'

const KNOWLEDGE_DIR_REL = 'knowledge/cross_functional'

// Security: pattern_id flows from LLM output into a filesystem path.
// Reject anything that isn't a snake_case slug prefixed with `xf_` so a
// hostile id like "../../etc/passwd" cannot escape KNOWLEDGE_DIR_REL.
// Mirror constraint in skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs.
const PATTERN_ID_REGEX = /^xf_[a-z0-9_]+$/
const patternIdRefuseReason = (id) =>
  `pattern_id ${JSON.stringify(id)} must match /^xf_[a-z0-9_]+$/ (lowercase snake_case prefixed with xf_)`

function validateFindings(findings) {
  const errors = []
  if (!findings || typeof findings !== 'object') {
    errors.push('findings must be an object')
    return errors
  }
  if (!Array.isArray(findings.gaps_found)) {
    errors.push('gaps_found must be an array')
  }
  if (!Array.isArray(findings.non_gaps)) {
    errors.push('non_gaps must be an array — every defect must appear in gaps_found or non_gaps')
  }
  return errors
}

// The provenance every article gets. `source_feature` is what lets a backtest
// exclude the lessons mined from the very feature it is replaying: the defects
// an article was mined from were filed AFTER that feature shipped, so
// retrieving the article hands a replay the answer key it is being scored on.
// Articles written before this field existed name their origin only in
// free-text `source_evidence`, which is why the backtest filter text-scans as
// well — see qa-plan-orchestrator's backtestArticleFilter.mjs.
const provenance = (findings, now) => ({
  type: 'cross_functional',
  status: 'draft',
  created_by: 'qa-plan-gap-miner',
  ...(findings?.feature_key ? { source_feature: findings.feature_key } : {}),
  version: 1,
  created_at: now,
})

function buildNewContent(finding, now, findings) {
  return serialize({ ...finding.if_new.frontmatter, ...provenance(findings, now) }, finding.if_new.body)
}

function buildMutatingContent(finding, now, findings) {
  const { full_frontmatter_and_body } = finding.if_reinforce_mutating
  return serialize(
    { ...full_frontmatter_and_body.frontmatter, ...provenance(findings, now) },
    full_frontmatter_and_body.body
  )
}

function processNewVerdict(finding, existing, knowledgeBase, now, findings) {
  const { pattern_id } = finding
  if (!PATTERN_ID_REGEX.test(pattern_id || '')) {
    return {
      kind: 'write_new',
      path: null,
      content: null,
      refuseReason: patternIdRefuseReason(pattern_id),
      patternId: pattern_id,
      defectKeys: finding.defect_keys,
    }
  }
  const path = join(knowledgeBase, `${pattern_id}.md`)
  if (existing.patternIds.includes(pattern_id)) {
    return {
      kind: 'write_new',
      path,
      content: null,
      refuseReason: `pattern_id '${pattern_id}' already exists in the knowledge base; use reinforce_additive or reinforce_mutating instead`,
      patternId: pattern_id,
      defectKeys: finding.defect_keys,
    }
  }
  return {
    kind: 'write_new',
    path,
    content: buildNewContent(finding, now, findings),
    refuseReason: null,
    patternId: pattern_id,
    defectKeys: finding.defect_keys,
  }
}

function processAdditiveVerdict(finding, existing, knowledgeBase) {
  const { pattern_id } = finding
  if (!PATTERN_ID_REGEX.test(pattern_id || '')) {
    return {
      kind: 'append_source_evidence',
      path: null,
      sourceEvidenceEntry: null,
      refuseReason: patternIdRefuseReason(pattern_id),
      patternId: pattern_id,
      defectKeys: finding.defect_keys,
    }
  }
  const path = join(knowledgeBase, `${pattern_id}.md`)
  // AC-P2-4 guard (L-1): reinforce_additive requires the pattern to exist in the inventory.
  // A hallucinated pattern_id must be refused with a documented reason so the operator
  // sees it in summary.md rather than having it silently skipped by the fs applier.
  if (!existing.patternIds.includes(pattern_id)) {
    return {
      kind: 'append_source_evidence',
      path,
      sourceEvidenceEntry: null,
      refuseReason: `reinforce_additive for nonexistent pattern_id '${pattern_id}': cannot reinforce a pattern that has no published article`,
      patternId: pattern_id,
      defectKeys: finding.defect_keys,
    }
  }
  const status = existing.statuses[pattern_id]
  if (status === 'deprecated') {
    return {
      kind: 'append_source_evidence',
      path,
      sourceEvidenceEntry: null,
      refuseReason: `matching article '${pattern_id}' is status:deprecated; gap-miner refuses to chain further. Operator must un-deprecate or pick a new pattern_id.`,
      patternId: pattern_id,
      defectKeys: finding.defect_keys,
    }
  }
  return {
    kind: 'append_source_evidence',
    path,
    sourceEvidenceEntry: { ...finding.if_reinforce_additive.source_evidence_block },
    refuseReason: null,
    patternId: pattern_id,
    defectKeys: finding.defect_keys,
  }
}

function processMutatingVerdict(finding, existing, knowledgeBase, now, findings) {
  const { pattern_id } = finding
  if (!PATTERN_ID_REGEX.test(pattern_id || '')) {
    return {
      kind: 'write_new',
      path: null,
      content: null,
      refuseReason: patternIdRefuseReason(pattern_id),
      patternId: pattern_id,
      defectKeys: finding.defect_keys,
    }
  }
  const newPath = join(knowledgeBase, `${pattern_id}.md`)
  const supersededPath = finding.if_reinforce_mutating.superseded_article_path
  const oldId = basename(supersededPath, '.md')
  const oldStatus = existing.statuses[oldId]
  if (oldStatus === 'deprecated') {
    return {
      kind: 'write_new',
      path: newPath,
      content: null,
      refuseReason: `matching article '${oldId}' is status:deprecated; gap-miner refuses to chain through deprecated article. Operator must resolve the deprecation chain first.`,
      patternId: pattern_id,
      defectKeys: finding.defect_keys,
    }
  }
  return {
    kind: 'write_new',
    path: newPath,
    content: buildMutatingContent(finding, now, findings),
    refuseReason: null,
    patternId: pattern_id,
    defectKeys: finding.defect_keys,
  }
}

export function applyGapFindings(findings, existing, now, runId) {
  const errors = validateFindings(findings)
  if (errors.length > 0) {
    return { writes: [], appends: [], errors }
  }

  const knowledgeBase = KNOWLEDGE_DIR_REL
  const writes = []
  const appends = []

  for (const finding of findings.gaps_found) {
    if (finding.verdict === 'new') {
      writes.push(processNewVerdict(finding, existing, knowledgeBase, now, findings))
    } else if (finding.verdict === 'reinforce_additive') {
      appends.push(processAdditiveVerdict(finding, existing, knowledgeBase))
    } else if (finding.verdict === 'reinforce_mutating') {
      const result = processMutatingVerdict(finding, existing, knowledgeBase, now, findings)
      writes.push(result)
    }
  }

  return { writes, appends, errors: [] }
}
