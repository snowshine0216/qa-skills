// Item 5.1/5.2 (plan 2026-07-16-parity-capability-gaps-remediation.md; ADR 0025
// §4/§5). Two independent halves of one trust boundary:
//
//   `validateCapabilityDraft` — the ONCE-ONLY, build-time grounding check. It
//   re-reads the run's OWN manifest/artifacts from disk (never trusts a
//   caller-supplied manifest object — that is what makes a signature
//   unnecessary: the draft-authoring agent is tool-less and cannot have
//   written either the manifest or any artifact, so there is no forger this
//   function has to defend against). It is called exactly once, by the
//   caller, before persisting; nothing in this module re-runs it against an
//   already-persisted article later, and it never will — the originating run
//   directory is expected to be gone by the time anyone reads the committed
//   article again (delta 2/3 of the plan's v5 revisions).
//
//   `persistCapabilityDraft` — the no-overwrite publish boundary.
//   `writeFileAtomicExclusive` (lib/json-io.mjs) is the ONLY no-overwrite
//   mechanism here; there is deliberately no lock module (ADR 0025 §6), and
//   this function never calls `validateCapabilityDraft` — grounding was
//   already proven once, by the caller, before this was invoked.
import { lstat, mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { writeFileAtomicExclusive } from '../../../../lib/json-io.mjs'
import { parseCapabilityMatrixStanzas, parseUnconfirmedIds, subtractUnconfirmedValues } from './capabilityArticle.mjs'
import { isSafeCapabilitySlug, isReferenceHash } from './featureTypeRouting.mjs'
import { promptExcerptsByReceipt } from './capabilityPromptExcerpts.mjs'
import { associateCapabilityArticle } from './parityMapStore.mjs'
import {
  GROUNDING_TOOLS,
  normalizeValue,
  normalizeForSpanMatch,
  splitFrontmatter,
  forceDraftStatus,
  frontmatterHasCapabilityMatrixTag,
  frontmatterSourceSlug,
  extractCapabilityMatrixFence,
  parseEvidenceBindingsTable,
  parseReceiptToken,
  stanzaTokens,
  isPathInside,
} from './capabilityDraftPersistHelpers.mjs'

const MAX_ASSERTION_SPAN_LENGTH = 500

const err = (code, message) => ({ code, message: message || code })

// ---- validateCapabilityDraft --------------------------------------------

async function readManifestFromDisk(manifestPath) {
  try {
    const raw = await readFile(manifestPath, 'utf8')
    return JSON.parse(raw)
  } catch (error) {
    return { error: err('CAPABILITY_DRAFT_MANIFEST_UNREADABLE', `${manifestPath}: ${error.message}`) }
  }
}

// I/O edge: resolve a `receipt:<attempt_id>#<artifact_id>` token against the
// manifest + fetch root. Shared by stanza-source validation and evidence-row
// validation — the SAME rules ground both.
//
// `promptExcerpts` is the receipt-token -> excerpt-text map from
// capabilityPromptExcerpts.mjs, i.e. exactly what the prompt inlined. It is
// computed ONCE per validation and threaded through rather than recomputed per
// row: selection reads every eligible artifact, and a draft binds many rows.
async function resolveReceiptToken(token, manifest, fetchRoot, promptExcerpts) {
  const parsed = parseReceiptToken(token)
  if (!parsed) return { ok: false, code: 'CAPABILITY_RECEIPT_TOKEN_MALFORMED' }

  const attempt = (manifest.attempts || []).find((a) => a.attempt_id === parsed.attemptId)
  if (!attempt) return { ok: false, code: 'CAPABILITY_RECEIPT_ATTEMPT_NOT_FOUND' }
  if (attempt.status !== 'ok') return { ok: false, code: 'CAPABILITY_RECEIPT_ATTEMPT_NOT_OK' }
  if (!GROUNDING_TOOLS.has(attempt.tool)) return { ok: false, code: 'CAPABILITY_RECEIPT_TOOL_NOT_GROUNDING' }
  if (attempt.artifact_id !== parsed.artifactId) return { ok: false, code: 'CAPABILITY_RECEIPT_ARTIFACT_ID_MISMATCH' }
  if (!attempt.artifact) return { ok: false, code: 'CAPABILITY_RECEIPT_NO_ARTIFACT' }

  const resolvedPath = resolve(fetchRoot, attempt.artifact)
  if (!isPathInside(fetchRoot, resolvedPath)) return { ok: false, code: 'CAPABILITY_RECEIPT_ARTIFACT_ESCAPES_FETCH_ROOT' }

  let stat
  try {
    stat = await lstat(resolvedPath)
  } catch {
    return { ok: false, code: 'CAPABILITY_RECEIPT_ARTIFACT_MISSING' }
  }
  if (!stat.isFile()) return { ok: false, code: 'CAPABILITY_RECEIPT_ARTIFACT_NOT_REGULAR' }

  const bytes = await readFile(resolvedPath)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (sha256 !== attempt.artifact_sha256) return { ok: false, code: 'CAPABILITY_RECEIPT_HASH_MISMATCH' }

  // The excerpt the PROMPT carried — never the artifact's full text. The
  // resolver is tool-less and can only quote what it was shown, so grounding
  // against anything wider fails open: a span from past the per-artifact
  // truncation cut, or from an artifact the budget shed entirely, would
  // validate clean against text that never reached the agent. Both sides read
  // the same selection (capabilityPromptExcerpts.mjs), so they are identical by
  // construction, not by comment.
  const excerpt = promptExcerpts?.get(token)
  if (excerpt === undefined) return { ok: false, code: 'CAPABILITY_RECEIPT_ARTIFACT_NOT_IN_PROMPT' }
  return { ok: true, artifactText: excerpt }
}

function validateStanzaSources(stanzas, manifest, fetchRoot, promptExcerpts) {
  return Promise.all(stanzas.map(async (stanza) => {
    if (!stanza.source) return err('CAPABILITY_DRAFT_STANZA_MISSING_SOURCE', `stanza "${stanza.id}" has no source`)
    const receipt = await resolveReceiptToken(stanza.source, manifest, fetchRoot, promptExcerpts)
    if (!receipt.ok) {
      return { ...err('CAPABILITY_DRAFT_STANZA_SOURCE_INVALID', `stanza "${stanza.id}" source "${stanza.source}" is not a groundable receipt (${receipt.code})`), stanzaId: stanza.id }
    }
    return null
  })).then((results) => results.filter(Boolean))
}

// Pure-ish (no I/O): does `span` (already normalized) contain a normalized
// `value` AND at least one non-stopword token derived from `stanzaId`.
function spanIsRelated(normalizedSpan, value, stanzaId) {
  const containsValue = normalizedSpan.toLowerCase().replace(/\s+/g, ' ').includes(normalizeValue(value))
  const tokens = stanzaTokens(stanzaId)
  const hasToken = tokens.length === 0 || tokens.some((t) => normalizedSpan.toLowerCase().includes(t))
  return { containsValue, hasToken }
}

async function validateBindingRow(row, manifest, fetchRoot, promptExcerpts) {
  if (String(row.assertion_span || '').length > MAX_ASSERTION_SPAN_LENGTH) {
    return [err('CAPABILITY_EVIDENCE_SPAN_TOO_LONG', `${row.stanza_id}/${row.value}: assertion_span exceeds ${MAX_ASSERTION_SPAN_LENGTH} chars`)]
  }
  const receipt = await resolveReceiptToken(row.receipt_token, manifest, fetchRoot, promptExcerpts)
  if (!receipt.ok) {
    return [err('CAPABILITY_EVIDENCE_RECEIPT_INVALID', `${row.stanza_id}/${row.value}: receipt_token "${row.receipt_token}" is not groundable (${receipt.code})`)]
  }
  const normalizedArtifact = normalizeForSpanMatch(receipt.artifactText)
  const normalizedSpan = normalizeForSpanMatch(row.assertion_span)
  if (!normalizedArtifact.includes(normalizedSpan)) {
    return [err('CAPABILITY_EVIDENCE_SPAN_NOT_FOUND', `${row.stanza_id}/${row.value}: assertion_span not found verbatim in the bound artifact`)]
  }
  const { containsValue, hasToken } = spanIsRelated(normalizedSpan, row.value, row.stanza_id)
  const errors = []
  if (!containsValue) errors.push(err('CAPABILITY_EVIDENCE_VALUE_ABSENT', `${row.stanza_id}/${row.value}: assertion_span does not contain the cited value`))
  if (!hasToken) errors.push(err('CAPABILITY_EVIDENCE_UNRELATED_CONCEPT', `${row.stanza_id}/${row.value}: assertion_span shares no token with the stanza id`))
  return errors
}

async function validateEvidenceBindings(normalizedDraftText, stanzas, manifest, fetchRoot, promptExcerpts) {
  const rows = parseEvidenceBindingsTable(normalizedDraftText)
  const byKey = new Map()
  for (const row of rows) {
    const key = `${row.stanza_id}::${normalizeValue(row.value)}`
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key).push(row)
  }

  const errors = []
  const expectedPairs = stanzas.flatMap((s) => s.values.map((value) => ({ stanzaId: s.id, value })))
  for (const pair of expectedPairs) {
    const key = `${pair.stanzaId}::${normalizeValue(pair.value)}`
    const matches = byKey.get(key) || []
    if (matches.length === 0) {
      errors.push(err('CAPABILITY_EVIDENCE_MISSING_ROW', `no ## Evidence bindings row for ${pair.stanzaId}/${pair.value}`))
      continue
    }
    if (matches.length > 1) {
      errors.push(err('CAPABILITY_EVIDENCE_DUPLICATE_ROW', `${matches.length} rows for ${pair.stanzaId}/${pair.value}`))
      continue
    }
    errors.push(...(await validateBindingRow(matches[0], manifest, fetchRoot, promptExcerpts)))
  }
  return errors
}

// I/O edge: the once-only, build-time grounding validation (delta 2 of the
// plan's v5 revisions). See the module header for why a later read of a
// persisted draft never calls this again.
export async function validateCapabilityDraft({ draftText, manifestPath, fetchRoot }) {
  const errors = []

  const manifest = await readManifestFromDisk(manifestPath)
  if (manifest.error) return { ok: false, errors: [manifest.error], stanzas: [], normalizedDraftText: null }

  const fm = splitFrontmatter(draftText)
  if (!fm) {
    return { ok: false, errors: [err('CAPABILITY_DRAFT_FRONTMATTER_MISSING', 'draft text has no leading --- frontmatter fence')], stanzas: [], normalizedDraftText: null }
  }

  if (!frontmatterHasCapabilityMatrixTag(fm.frontmatter)) errors.push(err('CAPABILITY_DRAFT_MISSING_TAG', 'frontmatter tags do not include capability-matrix'))
  const slug = frontmatterSourceSlug(fm.frontmatter)
  if (!slug || !isSafeCapabilitySlug(slug)) errors.push(err('CAPABILITY_DRAFT_INVALID_SOURCE', 'frontmatter source: is not legacy-capability-research/<safe-slug>'))

  const normalizedFrontmatter = forceDraftStatus(fm.frontmatter)
  const normalizedDraftText = `---${normalizedFrontmatter}---${fm.body}`

  const fence = extractCapabilityMatrixFence(normalizedDraftText)
  if (fence !== null && fence.includes(';')) errors.push(err('CAPABILITY_DRAFT_SEMICOLON_IN_FENCE', 'the fenced machine block contains a semicolon'))

  const { stanzas, diagnostics: stanzaDiagnostics } = parseCapabilityMatrixStanzas(normalizedDraftText)
  for (const d of stanzaDiagnostics) errors.push(err(`CAPABILITY_DRAFT_${d.code}`, JSON.stringify(d)))
  if (stanzas.length === 0) errors.push(err('CAPABILITY_DRAFT_NO_STANZAS', 'no stanzas parsed from the ## Capability matrix fence'))

  let unconfirmed = []
  try {
    unconfirmed = parseUnconfirmedIds(normalizedDraftText)
  } catch (error) {
    errors.push(err('CAPABILITY_DRAFT_UNCONFIRMED_MALFORMED', error.message))
  }
  const { diagnostics: overlapDiagnostics } = subtractUnconfirmedValues(stanzas, unconfirmed)
  if (overlapDiagnostics.some((d) => d.code === 'CAPABILITY_UNCONFIRMED_OVERLAP')) {
    errors.push(err('CAPABILITY_DRAFT_UNCONFIRMED_OVERLAP', 'a machine stanza value is also declared in ## Unconfirmed'))
  }

  if (stanzas.length > 0) {
    const promptExcerpts = await promptExcerptsByReceipt(manifest, fetchRoot)
    errors.push(...(await validateStanzaSources(stanzas, manifest, fetchRoot, promptExcerpts)))
    errors.push(...(await validateEvidenceBindings(normalizedDraftText, stanzas, manifest, fetchRoot, promptExcerpts)))
  }

  return { ok: errors.length === 0, errors, stanzas, normalizedDraftText }
}

// ---- persistCapabilityDraft ----------------------------------------------

// Pure-ish (no I/O beyond what the caller already read): does `existingText`
// carry the SAME provenance (source: legacy-capability-research/<slug>) as
// the target slug. Used only to shape a clearer error message — either way
// the outcome is CAPABILITY_ARTICLE_CONFLICT (revision 6: never overwrite).
function hasMatchingProvenance(existingText, slug) {
  const fm = splitFrontmatter(existingText)
  if (!fm) return false
  return frontmatterSourceSlug(fm.frontmatter) === slug
}

async function statOrNull(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

// I/O edge: the no-overwrite publish step. Returns without writing when the
// target is already byte-identical (idempotent recovery); throws
// CAPABILITY_ARTICLE_CONFLICT for any byte-different existing target,
// regardless of matching or non-matching provenance (revision 6 — never
// overwrite either way, the provenance check only shapes the message).
async function publishArticleExclusive(articlePath, draftText, slug) {
  const existingStat = await statOrNull(articlePath)
  if (existingStat) {
    if (!existingStat.isFile()) {
      throw Object.assign(new Error(`CAPABILITY_ARTICLE_NOT_REGULAR_FILE: ${articlePath} is a symlink or non-regular file — refusing to touch it`), { code: 'CAPABILITY_ARTICLE_NOT_REGULAR_FILE' })
    }
    const existingText = await readFile(articlePath, 'utf8')
    if (existingText === draftText) return
    const matching = hasMatchingProvenance(existingText, slug)
    throw Object.assign(new Error(
      `CAPABILITY_ARTICLE_CONFLICT: ${articlePath} already exists with different content ` +
      `(${matching ? 'matching' : 'non-matching'} provenance) — never overwritten; operator resolves`,
    ), { code: 'CAPABILITY_ARTICLE_CONFLICT' })
  }

  try {
    await writeFileAtomicExclusive(articlePath, draftText)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    // Raced with a concurrent writer between our stat and the exclusive
    // create. Re-read the winner and revalidate identical-or-conflict —
    // never assume our own bytes "should have" won.
    const winnerText = await readFile(articlePath, 'utf8')
    if (winnerText === draftText) return
    throw Object.assign(new Error(
      `CAPABILITY_ARTICLE_CONFLICT: ${articlePath} was created by a concurrent writer with different content`,
    ), { code: 'CAPABILITY_ARTICLE_CONFLICT' })
  }
}

// I/O edge: idempotent, never-overwrite publish + shard association. Never
// calls validateCapabilityDraft — grounding was already proven once, by the
// caller, before this ran (see module header).
export async function persistCapabilityDraft({ draftText, slug, referenceHash, knowledgeDir, mapDir, featureId }) {
  if (!isSafeCapabilitySlug(slug)) {
    throw Object.assign(new Error(`CAPABILITY_ARTICLE_INVALID_SLUG: ${JSON.stringify(slug)} is not a safe capability slug`), { code: 'CAPABILITY_ARTICLE_INVALID_SLUG' })
  }
  if (!isReferenceHash(referenceHash)) {
    throw Object.assign(new Error('CAPABILITY_ARTICLE_INVALID_REFERENCE_HASH: referenceHash must be a lowercase 64-hex sha256'), { code: 'CAPABILITY_ARTICLE_INVALID_REFERENCE_HASH' })
  }

  const domainDir = join(knowledgeDir, 'domain')
  const articlePath = join(domainDir, `${slug}.md`)
  if (!isPathInside(domainDir, articlePath)) {
    throw Object.assign(new Error(`CAPABILITY_ARTICLE_PATH_ESCAPE: ${articlePath} resolves outside ${domainDir}`), { code: 'CAPABILITY_ARTICLE_PATH_ESCAPE' })
  }

  await mkdir(domainDir, { recursive: true })
  await publishArticleExclusive(articlePath, draftText, slug)

  const mapEntry = await associateCapabilityArticle(mapDir, featureId, { slug, expectedReferenceHash: referenceHash })

  return { slug, articlePath, status: 'draft', mapEntry }
}
