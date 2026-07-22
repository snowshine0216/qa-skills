import { describe, it, expect } from 'vitest'
import {
  validateSectionReviewChecklist,
  validateCoveragePreservationAudit,
} from '../../lib/reviewContracts/qaPlanValidators.mjs'

// QPO-12: rewrite-request pairing now also accepts a row whose first cell equals the
// BF-N finding-id (in addition to the legacy required-action substring pairing).

const baseChecklistAllCanonical = `## Section Review Checklist

| section | checkpoint | status | evidence | required_action |
| --- | --- | --- | --- | --- |
| EndToEnd | Checkpoint 1 | pass | jira.md | none |
| Core Functional Flows | Checkpoint 2 | pass | jira.md | none |
| Error Handling / Recovery | Checkpoint 3 | pass | jira.md | none |
| Regression / Known Risks | Checkpoint 4 | pass | jira.md | none |
| Compatibility | Checkpoint 5 | pass | refs.md | none |
| Security | Checkpoint 6 | pass | jira.md | none |
| i18n | Checkpoint 7 | pass | jira.md | none |
| Accessibility | Checkpoint 8 | pass | jira.md | none |
| Performance / Resilience | Checkpoint 9 | pass | jira.md | none |
| Out of Scope / Assumptions | Checkpoint 10 | pass | jira.md | none |
`

describe('validateSectionReviewChecklist — BF-id pairing (QPO-12)', () => {
  it('accepts BF-N row-id pairing (rewrite-request first cell matches the BF-id, no required_action substring overlap)', () => {
    const content = `${baseChecklistAllCanonical}
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-1 | Compatibility | Layer empty | hard validator failure | add release-version stub citing standard-qa-checklist.md |

## Rewrite Requests

| finding_id | rewrite_summary |
| --- | --- |
| BF-1 | Append a Compatibility stub scenario (unrelated wording on purpose) |
`
    const result = validateSectionReviewChecklist(content)
    const pairingFailures = result.failures.filter((f) => f.includes('BF-1'))
    expect(pairingFailures).toEqual([])
  })

  it('still accepts legacy required-action substring pairing', () => {
    const content = `${baseChecklistAllCanonical}
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-2 | Security | Privilege boundary missing | hard validator failure | add explicit privilege-boundary scenario |

## Rewrite Requests

| step | section | scenario | required_action | notes |
| --- | --- | --- | --- | --- |
| 1 | Security | privilege-boundary stub | add explicit privilege-boundary scenario | reviewer note |
`
    const result = validateSectionReviewChecklist(content)
    const pairingFailures = result.failures.filter((f) => f.includes('BF-2'))
    expect(pairingFailures).toEqual([])
  })

  it('rejects a blocking finding with no matching rewrite request in either form', () => {
    const content = `${baseChecklistAllCanonical}
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-3 | EndToEnd | Missing AC mapping | acceptance gate failure | add [AC1]-tagged scenario |

## Rewrite Requests

| finding_id | rewrite_summary |
| --- | --- |
| BF-7 | Completely unrelated rewrite |
`
    const result = validateSectionReviewChecklist(content)
    const pairingFailures = result.failures.filter((f) => f.includes('BF-3'))
    expect(pairingFailures.length).toBeGreaterThan(0)
  })

  it('fails when Rewrite Requests table mixes 2-col and 5+-col rows (ambiguous shape)', () => {
    const content = `${baseChecklistAllCanonical}
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-9 | Security | Stub | hard validator failure | add stub |

## Rewrite Requests

| finding_id | rewrite_summary |
| --- | --- |
| BF-9 | Two-col row |
| 1 | Security | privilege-boundary stub | add stub | reviewer note |
`
    const result = validateSectionReviewChecklist(content)
    const shapeFailures = result.failures.filter((f) => f.includes('inconsistent column widths'))
    expect(shapeFailures.length).toBeGreaterThan(0)
  })

  it('fails when a Rewrite Requests row has 3 or 4 cells (neither accepted shape)', () => {
    const content = `${baseChecklistAllCanonical}
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-10 | Compatibility | Stub | hard validator failure | add release-version stub |

## Rewrite Requests

| a | b | c | d |
| --- | --- | --- | --- |
| BF-10 | Compatibility | stub | add release-version stub |
`
    const result = validateSectionReviewChecklist(content)
    const shapeFailures = result.failures.filter((f) => f.includes('inconsistent column widths'))
    expect(shapeFailures.length).toBeGreaterThan(0)
  })
})

describe('validateCoveragePreservationAudit — header validation (QPO-10)', () => {
  const scenario = `- Some Scenario
    * <P1> Some scenario title
        - step
            - step
                - confirm`
  const before = `## Plan\n${scenario}`
  const after = `## Plan\n${scenario}`

  it('accepts the canonical column header verbatim', () => {
    const reviewNotes = `## Coverage Preservation Audit

| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |
| --- | --- | --- | --- | --- | --- |
| Functional > Some Scenario > Some scenario title | preserved | preserved | jira.md | pass | unchanged |
`
    const result = validateCoveragePreservationAudit(reviewNotes, before, after)
    const headerFailures = result.failures.filter((f) => f.includes('column header'))
    expect(headerFailures).toEqual([])
  })

  it('accepts recognizable synonyms (Scenario / Prior Status / Current Status / Evidence / Disposition / Reason)', () => {
    const reviewNotes = `## Coverage Preservation Audit

| Scenario | Prior Status | Current Status | Evidence | Disposition | Reason |
| --- | --- | --- | --- | --- | --- |
| Some Scenario | preserved | preserved | jira.md | pass | unchanged |
`
    const result = validateCoveragePreservationAudit(reviewNotes, before, after)
    const headerFailures = result.failures.filter((f) => f.includes('column header'))
    expect(headerFailures).toEqual([])
  })

  it('reports a header-mismatch when the column header is completely wrong', () => {
    const reviewNotes = `## Coverage Preservation Audit

| Foo | Bar | Baz | Quux | Wibble | Wobble |
| --- | --- | --- | --- | --- | --- |
| Some Scenario | preserved | preserved | jira.md | pass | unchanged |
`
    const result = validateCoveragePreservationAudit(reviewNotes, before, after)
    const headerFailures = result.failures.filter((f) => f.includes('column header'))
    expect(headerFailures.length).toBeGreaterThan(0)
  })
})
