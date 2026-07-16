import { describe, it, expect } from 'vitest'
import { parseJiraIssueFields, parseRelatedChildSummaries } from '../../lib/sibling/jiraArtifactParse.mjs'

const CORE_FIELDS_DOC = `# Jira Issue: BCIN-8171

## Core Fields

| Field | Value |
| --- | --- |
| Key | BCIN-8171 |
| Type | Feature |
| Summary | Ability to display the objects information in Library Report object browser. |
| Components | None |
| Labels | Committed, InternalUXReviewed_PendoEmbeddingReviewed, Library_Report, Library_and_Dashboards, WorkstationWeb |

## Full Description

Some body text here.
`

const SUMMARY_FIELDS_DOC = `# Jira Issue: BCIN-8337

## Summary Fields

| Field | Value |
| --- | --- |
| Key | BCIN-8337 |
| Summary | Enhance the advanced sorting capability in report and modern grid. |
| Components | None |
| Labels | Committed, InternalUXReviewed_PendoEmbeddingReviewed, Library_Report, Library_and_Dashboards |
`

const METADATA_DOC = `# Jira Issue: BCIN-7289

## Metadata

| Field | Value |
|-------|-------|
| Key | BCIN-7289 |
| Summary | Replace Library Report Editor in Workstation with the one from Library for streamlined report authoring |
| Components | Library_and_Dashboards |
| Labels | InternalUXReviewed_PendoEmbeddingReviewed, Library_and_Dashboards |
`

describe('parseJiraIssueFields', () => {
  it('parses the ## Core Fields heading (BCIN-8171 real shape): labels comma-split, Components=None -> []', () => {
    const result = parseJiraIssueFields(CORE_FIELDS_DOC)
    expect(result.summary).toBe('Ability to display the objects information in Library Report object browser.')
    expect(result.labels).toEqual([
      'Committed',
      'InternalUXReviewed_PendoEmbeddingReviewed',
      'Library_Report',
      'Library_and_Dashboards',
      'WorkstationWeb',
    ])
    expect(result.components).toEqual([])
  })

  it('parses the ## Summary Fields heading variant (BCIN-8337 real shape)', () => {
    const result = parseJiraIssueFields(SUMMARY_FIELDS_DOC)
    expect(result.summary).toBe('Enhance the advanced sorting capability in report and modern grid.')
    expect(result.labels).toEqual([
      'Committed',
      'InternalUXReviewed_PendoEmbeddingReviewed',
      'Library_Report',
      'Library_and_Dashboards',
    ])
    expect(result.components).toEqual([])
  })

  it('parses the ## Metadata heading variant (BCIN-7289 fixture shape)', () => {
    const result = parseJiraIssueFields(METADATA_DOC)
    expect(result.summary).toBe(
      'Replace Library Report Editor in Workstation with the one from Library for streamlined report authoring',
    )
    expect(result.components).toEqual(['Library_and_Dashboards'])
    expect(result.labels).toEqual(['InternalUXReviewed_PendoEmbeddingReviewed', 'Library_and_Dashboards'])
  })

  it('strips markdown escaping and surrounding quotes from the summary cell', () => {
    const doc = `## Core Fields

| Field | Value |
| --- | --- |
| Summary | "Ability to sort by \\_metric\\_ value" |
`
    const result = parseJiraIssueFields(doc)
    expect(result.summary).toBe('Ability to sort by _metric_ value')
  })

  it('maps N/A label cell to an empty array', () => {
    const doc = `## Core Fields

| Field | Value |
| --- | --- |
| Summary | Some feature |
| Labels | N/A |
`
    const result = parseJiraIssueFields(doc)
    expect(result.labels).toEqual([])
  })

  it('maps a missing Summary row to null', () => {
    const doc = `## Core Fields

| Field | Value |
| --- | --- |
| Labels | Foo |
`
    const result = parseJiraIssueFields(doc)
    expect(result.summary).toBeNull()
  })

  it('dedupes labels case-insensitively, preserving first-seen order', () => {
    const doc = `## Core Fields

| Field | Value |
| --- | --- |
| Labels | Library_Report, library_report, WorkstationWeb |
`
    const result = parseJiraIssueFields(doc)
    expect(result.labels).toEqual(['Library_Report', 'WorkstationWeb'])
  })

  it('does not mutate its input string reference (pure function, returns a new object)', () => {
    const before = CORE_FIELDS_DOC
    const snapshot = String(CORE_FIELDS_DOC)
    parseJiraIssueFields(CORE_FIELDS_DOC)
    expect(before).toBe(snapshot)
  })

  it('matches rows by first-cell prefix, not by heading text (unrecognized heading still parses)', () => {
    const doc = `## Something Else Entirely

| Field | Value |
| --- | --- |
| Summary | Parsed regardless of heading |
| Components | Foo, Bar |
`
    const result = parseJiraIssueFields(doc)
    expect(result.summary).toBe('Parsed regardless of heading')
    expect(result.components).toEqual(['Foo', 'Bar'])
  })
})

describe('parseRelatedChildSummaries', () => {
  it('extracts "## Child Story: <KEY> — <summary>" headings (BCIN-8171 real shape)', () => {
    const doc = `# Related Issues: BCIN-8171

## Child Story: BCIN-7819 — [SgC-BICL] Ability to display the meta information of all objects in Library Report editor

### QA-relevance — testable behaviors introduced/changed

Some notes.

## Child Story: BCIN-9006 — Change default branch of object-browser to m2021

Some more notes.
`
    const result = parseRelatedChildSummaries(doc)
    expect(result).toEqual([
      '[SgC-BICL] Ability to display the meta information of all objects in Library Report editor',
      'Change default branch of object-browser to m2021',
    ])
  })

  it('extracts "### <KEY> — <summary>" headings (BCIN-8211 real shape)', () => {
    const doc = `## Child Issues

### BCIN-8183 — [SgC-BICL] Ability to jump to the start or the end of the element choices in the filter editor in Library

- Type / Status: Story / To Do
`
    const result = parseRelatedChildSummaries(doc)
    expect(result).toEqual([
      '[SgC-BICL] Ability to jump to the start or the end of the element choices in the filter editor in Library',
    ])
  })

  it('extracts child-issue tables whose columns include key and summary (BCIN-7289 real shape)', () => {
    const doc = `## Child Issues (All 33)

| Key | Summary | Status | Assignee | QA Relevance |
|-----|---------|--------|----------|-------------|
| BCIN-7806 | \`newEmbeddingReportWithApplication\` will display for a short time when creating report | Done | Bin (Jason) Xu | Regression |
| BCIN-7804 | [New report editor][Share] Items under 'Share' menu disabled in new created report | Done | Bin (Jason) Xu | Share menu |
`
    const result = parseRelatedChildSummaries(doc)
    expect(result).toEqual([
      '`newEmbeddingReportWithApplication` will display for a short time when creating report',
      "[New report editor][Share] Items under 'Share' menu disabled in new created report",
    ])
  })

  it('extracts a key+summary table even when Type sits between them (BCIN-8171 own child table)', () => {
    const doc = `## Child Issues (linked via \`parent\` field)

| Key | Type | Summary | Status | Assignee | Fix Ver | QA-relevance note |
| --- | --- | --- | --- | --- | --- | --- |
| BCIN-7819 | Story | Ability to display the meta information of all objects in Library Report editor | To Do | Wei (Irene) Jiang | 26.09 | Primary requirement story. |
`
    const result = parseRelatedChildSummaries(doc)
    expect(result).toEqual(['Ability to display the meta information of all objects in Library Report editor'])
  })

  it('returns an empty array when no child evidence is present', () => {
    expect(parseRelatedChildSummaries('# Related Issues: BCIN-0000\n\nNone.\n')).toEqual([])
  })

  it('does not mutate its input and returns a new array each call', () => {
    const doc = `## Child Story: BCIN-1 — Foo\n`
    const first = parseRelatedChildSummaries(doc)
    const second = parseRelatedChildSummaries(doc)
    expect(first).toEqual(second)
    expect(first).not.toBe(second)
  })
})
