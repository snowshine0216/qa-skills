import { describe, it, expect } from 'vitest'
import { normalizeSiblingMetadata } from '../../lib/sibling/metadataNormalize.mjs'

const BCIN_8171_JIRA_ISSUE = `# Jira Issue: BCIN-8171

## Core Fields

| Field | Value |
| --- | --- |
| Key | BCIN-8171 |
| Summary | Ability to display the objects information in Library Report object browser. |
| Components | None |
| Labels | Committed, InternalUXReviewed_PendoEmbeddingReviewed, Library_Report, Library_and_Dashboards, WorkstationWeb |
`

const BCIN_8171_RELATED_ISSUES = `# Related Issues: BCIN-8171

## Child Story: BCIN-7819 — [SgC-BICL] Ability to display the meta information of all objects in Library Report editor
`

describe('normalizeSiblingMetadata', () => {
  it('(a) BCIN-8171 shape: backfills feature_summary + labels from jira_issue when task.json is empty', () => {
    const task = { feature_id: 'BCIN-8171', feature_summary: null }
    const result = normalizeSiblingMetadata({ task, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: null })

    expect(result.taskPatch.feature_summary).toBe(
      'Ability to display the objects information in Library Report object browser.',
    )
    expect(result.taskPatch.jira_labels).toEqual([
      'Committed',
      'InternalUXReviewed_PendoEmbeddingReviewed',
      'Library_Report',
      'Library_and_Dashboards',
      'WorkstationWeb',
    ])
    expect(result.taskPatch.jira_components).toEqual([])

    expect(result.fieldProvenance.schema_version).toBe(1)
    expect(result.fieldProvenance.fields.feature_summary.origin).toBe('jira-artifact')
    expect(result.fieldProvenance.fields.jira_labels.origin).toBe('jira-artifact')
    expect(result.fieldProvenance.fields.jira_components.origin).toBe('jira-artifact')
    expect(result.fieldProvenance.fields.feature_summary.source).toBe('context/jira_issue_BCIN-8171.md')

    expect(result.profile.phrases.length + result.profile.distinctive_tokens.length).toBeGreaterThan(0)
    expect(result.taskPatch.sibling_retrieval_metadata).toBe(result.fieldProvenance)
    expect(result.warnings).not.toContain('insufficient retrieval metadata')
  })

  it('(b) an operator-set summary is preserved and not overwritten by the jira artifact', () => {
    const task = {
      feature_id: 'BCIN-8171',
      feature_summary: 'Operator-authored summary',
      sibling_retrieval_metadata: {
        schema_version: 1,
        fields: {
          feature_summary: {
            value: 'Operator-authored summary',
            origin: 'operator',
            source: 'task.json',
            source_sha256: 'deadbeef',
          },
        },
      },
    }
    const result = normalizeSiblingMetadata({ task, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: null })

    expect(result.taskPatch.feature_summary).toBe('Operator-authored summary')
    expect(result.fieldProvenance.fields.feature_summary.origin).toBe('operator')
    expect(result.fieldProvenance.fields.feature_summary.source_sha256).toBe('deadbeef')
  })

  it('(c) related-issue child summaries feed profile.child_phrases + profile_sources, never the persisted fields', () => {
    const task = { feature_id: 'BCIN-8171', feature_summary: null }
    const result = normalizeSiblingMetadata({
      task,
      jiraIssueText: null,
      relatedIssuesText: BCIN_8171_RELATED_ISSUES,
    })

    expect(result.taskPatch.feature_summary).toBeNull()
    expect(result.taskPatch.jira_labels).toEqual([])
    expect(result.taskPatch.jira_components).toEqual([])

    expect(result.profile.child_phrases.length).toBeGreaterThan(0)
    expect(result.fieldProvenance.profile_sources).toEqual([
      {
        origin: 'related-issue-artifact',
        source: 'context/jira_related_issues_BCIN-8171.md',
        source_sha256: expect.any(String),
      },
    ])
  })

  it('(d) empty + generic-only metadata produces the "insufficient retrieval metadata" warning', () => {
    const task = { feature_id: 'BCIN-0000', feature_summary: null }
    const genericOnlyIssue = `## Core Fields

| Field | Value |
| --- | --- |
| Summary | Ability to enhance the report |
`
    const result = normalizeSiblingMetadata({ task, jiraIssueText: genericOnlyIssue, relatedIssuesText: null })
    expect(result.profile.phrases).toEqual([])
    expect(result.profile.distinctive_tokens).toEqual([])
    expect(result.warnings).toContain('insufficient retrieval metadata')
  })

  it('(e) a rerun with an unchanged jira-artifact hash preserves an equal provenance record', () => {
    const task1 = { feature_id: 'BCIN-8171', feature_summary: null }
    const first = normalizeSiblingMetadata({ task: task1, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: null })

    const task2 = { ...task1, ...first.taskPatch }
    const second = normalizeSiblingMetadata({ task: task2, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: null })

    expect(second.fieldProvenance.fields.feature_summary).toEqual(first.fieldProvenance.fields.feature_summary)
    expect(second.fieldProvenance.fields.jira_labels).toEqual(first.fieldProvenance.fields.jira_labels)
  })

  it('(f) a jira-artifact field is refreshed when the artifact text changes', () => {
    const task1 = { feature_id: 'BCIN-8171', feature_summary: null }
    const first = normalizeSiblingMetadata({ task: task1, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: null })

    const changedIssue = BCIN_8171_JIRA_ISSUE.replace(
      'Ability to display the objects information in Library Report object browser.',
      'Ability to display the objects information in Library Report object browser, with new sort options.',
    )
    const task2 = { ...task1, ...first.taskPatch }
    const second = normalizeSiblingMetadata({ task: task2, jiraIssueText: changedIssue, relatedIssuesText: null })

    expect(second.taskPatch.feature_summary).toBe(
      'Ability to display the objects information in Library Report object browser, with new sort options.',
    )
    expect(second.fieldProvenance.fields.feature_summary.source_sha256).not.toBe(
      first.fieldProvenance.fields.feature_summary.source_sha256,
    )
    expect(second.fieldProvenance.fields.feature_summary.origin).toBe('jira-artifact')
  })

  it('infers "legacy-task" origin for a pre-existing non-empty task value with no provenance record', () => {
    const task = { feature_id: 'BCIN-8171', feature_summary: 'A legacy pre-existing summary' }
    const result = normalizeSiblingMetadata({ task, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: null })

    expect(result.taskPatch.feature_summary).toBe('A legacy pre-existing summary')
    expect(result.fieldProvenance.fields.feature_summary.origin).toBe('legacy-task')
    expect(result.fieldProvenance.fields.feature_summary.source).toBe('task.json')
  })

  it('retains the last known jira-artifact value and warns when the artifact source is unavailable on a later pass', () => {
    const task1 = { feature_id: 'BCIN-8171', feature_summary: null }
    const first = normalizeSiblingMetadata({ task: task1, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: null })

    const task2 = { ...task1, ...first.taskPatch }
    const second = normalizeSiblingMetadata({ task: task2, jiraIssueText: null, relatedIssuesText: null })

    expect(second.taskPatch.feature_summary).toBe(first.taskPatch.feature_summary)
    expect(second.fieldProvenance.fields.feature_summary.origin).toBe('jira-artifact')
    expect(second.warnings).toContain('jira-artifact source unavailable for feature_summary')
  })

  it('never mutates the input task object', () => {
    const task = { feature_id: 'BCIN-8171', feature_summary: null }
    const snapshot = JSON.parse(JSON.stringify(task))
    normalizeSiblingMetadata({ task, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: BCIN_8171_RELATED_ISSUES })
    expect(task).toEqual(snapshot)
  })

  it('taskPatch is a new object distinct from task', () => {
    const task = { feature_id: 'BCIN-8171', feature_summary: null }
    const result = normalizeSiblingMetadata({ task, jiraIssueText: BCIN_8171_JIRA_ISSUE, relatedIssuesText: null })
    expect(result.taskPatch).not.toBe(task)
  })
})
