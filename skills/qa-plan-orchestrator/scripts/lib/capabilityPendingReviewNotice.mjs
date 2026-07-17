// Plan Item 5.5 (2026-07-16-parity-capability-gaps-remediation.md; ADR 0025
// §5). ONE pure renderer, ONE string: every resolved capability article whose
// `reviewStatus` is `draft` — whether a restored historical local article or
// a freshly remote-built one (delta 3: no origin field anywhere) — is
// surfaced through this exact notice, injected deterministically at every
// persisted-plan write boundary (phase 4b, 4c, 5a, 5b, 6, finalization, and
// refine) so a later compression/review step can never silently drop the
// row. `pendingReview` is the `{slug, path}` shape `ensureCapabilityEvidence`
// already returns — this module never inspects `path` (only `slug` feeds the
// notice text), which is exactly what makes a local and a remote-built draft
// render byte-identical modulo slug (ADR 0025 §5's one-lifecycle contract).
const ADMIN_CLI = 'node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs'

// Pure: the exact, pin-worthy notice sentence. Never paraphrase this —
// downstream operators copy/paste the promote/demote commands verbatim, and
// `capability-draft-admin.mjs`'s CLI contract is exactly
// `promote|demote --feature <KEY> --slug <slug>` (verified against
// `runCapabilityDraftAdminCli`'s own `parseArgs`).
export function buildCapabilityPendingReviewNoticeText(pendingReview, featureId) {
  const slug = pendingReview.slug
  return (
    `Capability article ${slug} is an UNREVIEWED draft (status: draft). ` +
    `Review knowledge/domain/${slug}.md. ` +
    `Promote: ${ADMIN_CLI} promote --feature ${featureId} --slug ${slug}. ` +
    `Demote: ${ADMIN_CLI} demote --feature ${featureId} --slug ${slug}.`
  )
}

// Pure: does `text` contain a line that LOOKS like a pending-review notice,
// for ANY slug — this is what lets a stale notice (a prior run's slug, or an
// agent-authored variant) be found and replaced without a separate tracking
// marker. Detection is deliberately looser than the exact string this module
// emits (case-insensitive, tolerant of an optional bullet/priority-tag
// prefix an agent may have added per phase 4a's prompt instruction) —
// over-matching here only means "replace it," never "leave a duplicate."
const NOTICE_DETECT_PATTERN = /^[ \t]*(?:[-*][ \t]+)?(?:<P\d+>[ \t]+)?Capability article \S+ is an UNREVIEWED draft \(status: draft\)\..*$/i

function stripExistingNoticeLines(lines) {
  return lines.filter((line) => !NOTICE_DETECT_PATTERN.test(line))
}

// Pure: is `line` a top-level "Out of Scope / Assumptions" section marker in
// either convention this codebase uses — the real qa_plan_final.md/XMindMark
// outline's column-0 bullet (`- Out of Scope / Assumptions`, per
// CANONICAL_TOP_LAYERS in qaPlanValidators.mjs), or a `##`/`###` markdown
// heading (other generated documents in this pipeline use headings). Matches
// "out of scope" or "assumptions" case-insensitively so an "## Assumptions"-
// only heading (no "Out of Scope" half) still counts.
function isOutOfScopeSectionHeading(line) {
  if (/^#{2,3}[ \t]+.*(?:out of scope|assumptions)/i.test(line)) return true
  if (/^-[ \t]+.*(?:out of scope|assumptions)/i.test(line)) return true
  return false
}

// Pure: build the notice's own list-item line, nested one level under
// whichever section heading it lands under — matches the real fixture
// convention (4-space child indent under a column-0 top-level bullet; see
// scripts/test/fixtures/xmindmark/qa_plan_final.md).
function noticeListItem(noticeText) {
  return `    - ${noticeText}`
}

// Pure: builds a brand-new "- Out of Scope / Assumptions" section carrying
// only the notice, appended to the end of the document. Bullet-style (not a
// `##` heading) because every real call site of this function operates on
// the XMindMark-outline-shaped qa_plan_final.md draft, never a `##`-headed
// document.
function appendNewSection(lines, noticeText) {
  const needsBlankLineBefore = lines.length > 0 && lines[lines.length - 1].trim() !== ''
  return [
    ...lines,
    ...(needsBlankLineBefore ? [''] : []),
    '- Out of Scope / Assumptions',
    noticeListItem(noticeText),
  ]
}

// Pure: the ONE transform. Returns `planText` unchanged when `pendingReview`
// is falsy (nothing to surface — this function does not manage removal on
// promotion; that is `ensureCapabilityEvidence`'s job at the state layer, not
// this renderer's). When `pendingReview` is set: strips ANY existing
// notice-shaped line (idempotent re-injection of the SAME notice, and stale-
// notice replacement of a DIFFERENT one, are the same code path — both
// collapse to "remove whatever was there, then place the current one"), then
// injects the current notice as the first child of the Out of Scope /
// Assumptions section (creating that section if none exists yet).
export function ensureCapabilityPendingReviewNotice(planText, pendingReview, featureId) {
  const original = String(planText ?? '')
  if (!pendingReview) return original

  const noticeText = buildCapabilityPendingReviewNoticeText(pendingReview, featureId)
  const lines = stripExistingNoticeLines(original.split('\n'))
  const headingIndex = lines.findIndex(isOutOfScopeSectionHeading)

  const nextLines = headingIndex === -1
    ? appendNewSection(lines, noticeText)
    : [...lines.slice(0, headingIndex + 1), noticeListItem(noticeText), ...lines.slice(headingIndex + 1)]

  return nextLines.join('\n')
}

// Pure: does `text` already carry the CURRENT exact notice (not just a
// notice-shaped line)? Used as the hard-fail assertion after deterministic
// injection — `pendingReview` falsy trivially satisfies it (nothing
// required).
export function hasCapabilityPendingReviewNotice(text, pendingReview, featureId) {
  if (!pendingReview) return true
  return String(text ?? '').includes(buildCapabilityPendingReviewNoticeText(pendingReview, featureId))
}

// Pure (given a pure `injectNotice`): the deterministic-injection contract
// every persisted-plan write boundary (phase 4b, 4c, 5a, 5b, 6, finalization,
// refine) calls before writing a draft to disk. Never trusts an agent's own
// compliance with the phase-4a prompt's pending-review instruction — always
// re-derives the row via the pure renderer, then asserts it is actually
// there. `injectNotice` is injectable (defaults to the real renderer) purely
// so this hard-fail backstop stays testable without needing to fabricate an
// impossible real-world "injection silently failed" scenario.
export function applyCapabilityPendingReviewNotice(content, pendingReview, featureId, injectNotice = ensureCapabilityPendingReviewNotice) {
  const updated = injectNotice(content, pendingReview, featureId)
  if (!hasCapabilityPendingReviewNotice(updated, pendingReview, featureId)) {
    const slug = pendingReview?.slug ?? '(unknown slug)'
    throw new Error(
      `CAPABILITY_DRAFT_PENDING_REVIEW_NOTICE_MISSING: deterministic injection failed to place the pending-review ` +
      `notice for slug ${slug} (feature ${featureId}) — this is a bug in the injector, not an agent-compliance gap.`,
    )
  }
  return updated
}
