/**
 * phase5a evaluator — review/refactor.
 *
 * Reads `context/review_delta_<id>.md` (verdict) and
 * `context/review_notes_<id>.md` (audit findings). The structural checks:
 *   1. review_delta exists with a recognised verdict.
 *   2. review_notes exists and cites at least N specific section names — a
 *      proxy for actionability. Vague reviews don't help the next round.
 *   3. The notes contain a "Coverage Preservation Audit" section — this is
 *      the smoking gun for review-time prompt drift.
 */
import { contextPath, readTextIfExists, relativeTo } from './shared/readArtifact.mjs'
import { countSectionCitations, countTopLevelSections, extractSection, extractVerdict } from './shared/verdict.mjs'

const VERDICT_HEADINGS = ['## Verdict After Refactor', '## Final Disposition', '## Verdict']
const MIN_SECTION_CITATIONS = 5

export async function evaluate({ runDir, featureId }) {
  const deltaPath = contextPath(runDir, `review_delta_${featureId}.md`)
  const notesPath = contextPath(runDir, `review_notes_${featureId}.md`)
  const [deltaContent, notesContent] = await Promise.all([
    readTextIfExists(deltaPath),
    readTextIfExists(notesPath),
  ])

  const validators = []
  const artifact_paths = []
  let verdict = ''
  let citationCount = 0
  let notesSectionCount = 0
  let hasCoveragePreservationSection = false

  if (!deltaContent) {
    validators.push({ name: 'review_delta_present', ok: false, failures: [`Missing: ${relativeTo(runDir, deltaPath)}`] })
  } else {
    validators.push({ name: 'review_delta_present', ok: true, failures: [] })
    verdict = extractVerdict(deltaContent, VERDICT_HEADINGS)
    validators.push({
      name: 'verdict_present',
      ok: Boolean(verdict),
      failures: verdict ? [] : [`No recognised verdict under ${VERDICT_HEADINGS.join(' / ')}`],
    })
    artifact_paths.push(relativeTo(runDir, deltaPath))
  }

  if (!notesContent) {
    validators.push({ name: 'review_notes_present', ok: false, failures: [`Missing: ${relativeTo(runDir, notesPath)}`] })
  } else {
    validators.push({ name: 'review_notes_present', ok: true, failures: [] })
    citationCount = countSectionCitations(notesContent)
    notesSectionCount = countTopLevelSections(notesContent)
    hasCoveragePreservationSection = Boolean(extractSection(notesContent, '## Coverage Preservation Audit'))
    validators.push({
      name: 'review_notes_cite_specific_criteria',
      ok: citationCount >= MIN_SECTION_CITATIONS,
      failures: citationCount < MIN_SECTION_CITATIONS
        ? [`Only ${citationCount} section/code citations in notes (min ${MIN_SECTION_CITATIONS}); review may be too vague`]
        : [],
    })
    validators.push({
      name: 'has_coverage_preservation_audit',
      ok: hasCoveragePreservationSection,
      failures: hasCoveragePreservationSection ? [] : ['review_notes missing "## Coverage Preservation Audit" section'],
    })
    artifact_paths.push(relativeTo(runDir, notesPath))
  }

  const missing = !deltaContent || !notesContent

  return {
    phase: 'phase5a',
    missing,
    quantitative: {
      verdict: verdict || null,
      review_notes_section_count: notesSectionCount,
      review_notes_citation_count: citationCount,
      delta_byte_size: deltaContent ? deltaContent.length : 0,
      notes_byte_size: notesContent ? notesContent.length : 0,
    },
    validators,
    artifact_paths,
    notes: missing ? ['phase 5a artifacts incomplete — fixture may be from earlier phase'] : [],
  }
}
