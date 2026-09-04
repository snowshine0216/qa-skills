import {
  didNotReproDraftMeetsContract,
  markdownH2s,
  markdownH3s,
  markdownSection,
  reproducedDraftMeetsContract,
} from '../draft/comment-structure.mjs'
import { investigationResultClaimErrors } from '../draft/investigation-claims.mjs'
import { CLAIM_VOCABULARY } from './ledger-contract.mjs'
import { validateCausationLedger } from './ledger-validation.mjs'

function draftMeetsContract(markdown) {
  const headings = [...markdownH2s(markdown), ...markdownH3s(markdown)]
  return headings.includes('In-house reproduction decision')
    ? didNotReproDraftMeetsContract(markdown)
    : reproducedDraftMeetsContract(markdown)
}

function axisToken(name, value) {
  return `\`${name}\`: \`${value}\``
}

function requiredAxisTokens(ledger) {
  const tokens = [
    axisToken('scopeDomain', ledger.scopeDomain),
    axisToken('changeStatus', ledger.changeStatus),
    axisToken('causalStatus', ledger.causalStatus),
  ]
  if (ledger.schemaVersion === 2) tokens.push(axisToken('failureLayer', ledger.failureLayer))
  return tokens
}

function regressionAssessmentMatches({ markdown, ledger, validation }) {
  if (!validation.valid) return true
  const extracted = markdownSection(markdown, '### Regression assessment')
  if (extracted.count !== 1) return false
  return requiredAxisTokens(ledger).every((token) => extracted.section.includes(token))
}

function claimVocabularyOutsideAllowedSections(markdown) {
  const normalized = String(markdown ?? '').replace(/\r\n/g, '\n')
  const allowed = [
    markdownSection(normalized, '## Investigation result').section,
    markdownSection(normalized, '### Regression assessment').section,
  ].filter(Boolean)
  const remainder = allowed.reduce(
    (text, section) => text.replace(section, ''),
    normalized,
  )
  const prose = remainder
    .split('\n')
    .filter((line) => !/^#{1,3} /.test(line))
    .join('\n')
  return CLAIM_VOCABULARY.test(prose)
}

export function assertPublishableArtifacts({ markdown, ledger }) {
  const validation = validateCausationLedger(ledger)
  const errors = [
    ...validation.errors,
    ...(!draftMeetsContract(markdown)
      ? ['draft headings do not match the conditional Jira comment contract']
      : []),
    ...(!regressionAssessmentMatches({ markdown, ledger, validation })
      ? ['regression assessment must project the ledger axes']
      : []),
    ...(claimVocabularyOutsideAllowedSections(markdown)
      ? ['causal claim vocabulary outside Investigation result and Regression assessment is not allowed']
      : []),
    ...investigationResultClaimErrors({ markdown, ledger }),
  ]
  if (errors.length > 0) throw new Error(`Causation preflight failed:\n- ${errors.join('\n- ')}`)
}
