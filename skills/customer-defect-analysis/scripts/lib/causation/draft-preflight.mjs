import {
  didNotReproDraftMeetsContract,
  markdownH2s,
  reproducedDraftMeetsContract,
} from '../draft/comment-structure.mjs'
import { renderCausalEvidenceSection } from './causal-renderer.mjs'
import { CLAIM_VOCABULARY } from './ledger-contract.mjs'
import { validateCausationLedger } from './ledger-validation.mjs'

function normalizeMarkdownSection(markdown) {
  return String(markdown ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim()
}

function causalSectionParts(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n')
  const starts = lines.flatMap((line, index) => (
    line.trim() === '## Classification and causal evidence' ? [index] : []
  ))
  if (starts.length !== 1) {
    return { section: '', outside: String(markdown ?? ''), count: starts.length }
  }
  const start = starts[0]
  const relativeEnd = lines.slice(start + 1).findIndex((line) => /^## [^#]/.test(line))
  const end = relativeEnd === -1 ? lines.length : start + 1 + relativeEnd
  return {
    section: lines.slice(start, end).join('\n'),
    outside: [...lines.slice(0, start), ...lines.slice(end)].join('\n'),
    count: 1,
  }
}

function draftMeetsContract(markdown) {
  const headings = markdownH2s(markdown)
  const firstHeading = headings[0] ?? ''
  return headings.includes('In-house reproduction decision')
    || /tried|could not reproduce|did not reproduce/i.test(firstHeading)
    ? didNotReproDraftMeetsContract(markdown)
    : reproducedDraftMeetsContract(markdown)
}

function generatedSectionMatches({ causalSection, ledger, validation }) {
  if (!validation.valid || causalSection.count !== 1) return validation.valid === false
  return normalizeMarkdownSection(causalSection.section)
    === normalizeMarkdownSection(renderCausalEvidenceSection(ledger))
}

export function assertPublishableArtifacts({ markdown, ledger }) {
  const validation = validateCausationLedger(ledger)
  const causalSection = causalSectionParts(markdown)
  const errors = [
    ...validation.errors,
    ...(!draftMeetsContract(markdown)
      ? ['draft headings do not match the conditional Jira comment contract']
      : []),
    ...(!generatedSectionMatches({ causalSection, ledger, validation })
      ? ['classification and causal evidence section must exactly match the generated ledger projection']
      : []),
    ...(CLAIM_VOCABULARY.test(causalSection.outside)
      ? ['causal claim vocabulary outside the generated section is not allowed']
      : []),
  ]
  if (errors.length > 0) throw new Error(`Causation preflight failed:\n- ${errors.join('\n- ')}`)
}
