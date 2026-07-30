// Pure: render a strategy-knowledge wiki article for one collapse decision
// (Stage 6 step 5, P2.5.3). Deterministic — this article records a decision
// that has ALREADY been made (by an operator, via --confirm-collapse); there
// is no summarization or judgment left to perform, so it is composed directly
// rather than dispatched to qa-wiki-compiler. It follows the exact frontmatter
// shape every other article in skills/strategy-knowledge/knowledge/ uses, with
// `status: draft` — the same status the real qa-wiki-compiler dispatch writes
// (see articleCompiler.mjs's compileFromLlmOutput) — so promotion review still
// applies identically.
//
// The point of writing this at all: the NEXT feature whose spine resolver
// proposes the SAME (or a related) collapse retrieves this article in its own
// phase 0 knowledge refresh and sees the prior answer and its evidence,
// instead of re-litigating from zero.
import { CANONICAL_TAGS } from '../../../../strategy-knowledge/scripts/lib/article-schema/tagRegistry.mjs'
import { serialize } from '../../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs'

// Registry platform name -> canonical tag. Only platforms with a 1:1 canonical
// tag are mapped; a platform with none (e.g. Developer, the mobile Apple
// client, Android — this registry has no per-mobile-client tag yet) is still
// named in the body text and applies_to_keywords, just not force-fit into an
// invented tag.
const PLATFORM_TAGS = Object.freeze({ Library: 'library', Workstation: 'workstation', BIWeb: 'bi-web' })

const isLocalizationDispute = (dimensionId) => /local|i18n|string|message/i.test(dimensionId)

function tagsFor(proposal) {
  const surfaces = proposal?.surfaces ?? []
  const tags = surfaces.map((s) => PLATFORM_TAGS[s]).filter(Boolean)
  if (isLocalizationDispute(proposal?.dimensionId ?? '')) tags.push('i18n')
  tags.push('test')
  return [...new Set(tags)].filter((t) => CANONICAL_TAGS.has(t))
}

function keywordsFor({ dimensionId, classId, proposal }) {
  const words = new Set([dimensionId, classId, 'collapse', 'equivalence', 'value equivalence'])
  for (const surface of proposal?.surfaces ?? []) words.add(surface)
  if (proposal?.representative) words.add(proposal.representative)
  for (const member of proposal?.members ?? []) words.add(member.value)
  return [...words].filter(Boolean)
}

const dateOnly = (iso) => String(iso ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10)

/** Pure: `<dimension>:<class>` -> a filesystem-safe slug, stable across reruns. */
export function collapseArticleSlug(key) {
  return `collapse-${String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`
}

function renderMemberLine(member) {
  const evidence = member.evidenceIds?.length > 0 ? member.evidenceIds.join(', ') : 'none recorded'
  return `- "${member.value}" — ${member.reason ?? '(no reason recorded)'} (evidence: ${evidence})`
}

/**
 * Pure: `{ slug, markdown }` for one confirmed/rejected collapse.
 *
 * `proposal` (collapseProposals.mjs's shape) is optional — a decision can be
 * recorded before the exact proposal that triggered it is known (e.g. a
 * pre-emptive `--confirm-collapse` on first run). When present it enriches
 * the article with the representative/members/surfaces; when absent the
 * article still records the verdict and rationale, just without that detail.
 */
export function buildCollapseKnowledgeArticle({ featureId, key, decision, proposal = null }) {
  const [dimensionId, classId] = String(key).split(':')
  const verdict = decision.verdict
  const verb = verdict === 'accept' ? 'ACCEPTED' : 'REJECTED'
  const frontmatter = {
    type: 'domain',
    title: `Collapse decision: ${key} — ${verb}`,
    status: 'draft',
    created_at: dateOnly(decision.decided_at),
    source: `qa-plan-orchestrator ${featureId} phase2.5 collapse gate`,
    applies_to_keywords: keywordsFor({ dimensionId, classId, proposal }),
    tags: tagsFor(proposal),
  }
  const parityLine = proposal?.parity
    ? `\nThis is a CROSS-SURFACE claim (${proposal.surfaces.join(' <-> ')}) — each client is a separate implementation.\n`
    : ''
  const detail = proposal
    ? [
      '',
      `## What was proposed`,
      '',
      `Fold the following into representative **"${proposal.representative}"**:`,
      '',
      ...proposal.members.map(renderMemberLine),
    ].join('\n')
    : ''
  const body = [
    '',
    `## Decision`,
    '',
    `\`${key}\` was **${verb}** by ${decision.decided_by} on ${decision.decided_at}.`,
    parityLine,
    `## Rationale`,
    '',
    decision.rationale || '(no rationale recorded)',
    detail,
    '',
    `## Evidence cited`,
    '',
    (decision.evidence_refs ?? []).length > 0 ? decision.evidence_refs.join(', ') : '(none recorded)',
    '',
  ].join('\n')
  return { slug: collapseArticleSlug(key), markdown: serialize(frontmatter, body) }
}
