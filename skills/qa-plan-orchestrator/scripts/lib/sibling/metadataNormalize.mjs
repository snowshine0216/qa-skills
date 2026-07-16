// Deterministic post-Phase-1 metadata normalization (spec §4, plan Task 5).
// Composes the Jira-artifact parser, tokenizer/profile builder, and
// canonical-JSON hasher. Pure: never mutates `task`; always returns new
// values via `taskPatch`.

import { parseJiraIssueFields, parseRelatedChildSummaries } from './jiraArtifactParse.mjs'
import { buildRetrievalProfile, profileHash as computeProfileHash } from './profile.mjs'
import { canonicalize, sha256Hex } from './canonicalJson.mjs'

const SCHEMA_VERSION = 1

// Non-empty values under these origins are protected from artifact backfill
// (spec §4): the field keeps its current value/origin across reruns.
const PROTECTED_ORIGINS = new Set(['operator', 'direct-jira', 'legacy-task'])

function cloneValue(value) {
  return Array.isArray(value) ? [...value] : value
}

function isEmptyScalar(value) {
  return value === null || value === undefined || value === ''
}

function isEmptyArray(value) {
  return !Array.isArray(value) || value.length === 0
}

function legacyTaskHash(value) {
  return sha256Hex(canonicalize(value === undefined ? null : value))
}

// A "valid" existing provenance record has at least a string `origin`.
function readExistingField(task, fieldKey) {
  const existing = task?.sibling_retrieval_metadata?.fields?.[fieldKey]
  if (!existing || typeof existing.origin !== 'string') return null
  return existing
}

function buildJiraArtifactSource({ currentKey, jiraIssueText, parsedValue }) {
  const available = typeof jiraIssueText === 'string' && jiraIssueText.trim().length > 0
  return {
    available,
    value: parsedValue,
    hash: available ? sha256Hex(jiraIssueText) : null,
    sourcePath: 'context/jira_issue_' + (currentKey || 'unknown') + '.md',
  }
}

// Reparse-every-pass jira-artifact resolution. When the source is present,
// the freshly parsed value + hash always win (this is what makes a changed
// artifact "refresh" and an unchanged artifact reproduce the same record).
// When the source is absent/unparsable, the last known value is retained
// with a typed warning.
function resolveFromJiraArtifact({ existing, artifact, fieldName }) {
  if (artifact.available) {
    const value = cloneValue(artifact.value)
    return {
      value,
      provenance: { value, origin: 'jira-artifact', source: artifact.sourcePath, source_sha256: artifact.hash },
      warning: null,
    }
  }
  const value = existing ? cloneValue(existing.value) : cloneValue(artifact.value)
  return {
    value,
    provenance: {
      value,
      origin: 'jira-artifact',
      source: existing ? existing.source : artifact.sourcePath,
      source_sha256: existing ? existing.source_sha256 : null,
    },
    warning: 'jira-artifact source unavailable for ' + fieldName,
  }
}

function resolveField({ fieldName, taskValue, isEmpty, existing, artifact }) {
  if (existing && PROTECTED_ORIGINS.has(existing.origin) && !isEmpty(taskValue)) {
    const value = cloneValue(taskValue)
    return { value, provenance: { ...existing, value: cloneValue(existing.value) }, warning: null }
  }

  if (existing && existing.origin === 'jira-artifact') {
    return resolveFromJiraArtifact({ existing, artifact, fieldName })
  }

  if (!isEmpty(taskValue)) {
    const value = cloneValue(taskValue)
    return {
      value,
      provenance: { value, origin: 'legacy-task', source: 'task.json', source_sha256: legacyTaskHash(taskValue) },
      warning: null,
    }
  }

  return resolveFromJiraArtifact({ existing: null, artifact, fieldName })
}

function resolveAllFields({ task, currentKey, jiraIssueText, parsedJira }) {
  const fieldDefs = [
    { key: 'feature_summary', isEmpty: isEmptyScalar, parsedValue: parsedJira.summary },
    { key: 'jira_labels', isEmpty: isEmptyArray, parsedValue: parsedJira.labels },
    { key: 'jira_components', isEmpty: isEmptyArray, parsedValue: parsedJira.components },
  ]
  const resolved = {}
  for (const def of fieldDefs) {
    resolved[def.key] = resolveField({
      fieldName: def.key,
      taskValue: task?.[def.key],
      isEmpty: def.isEmpty,
      existing: readExistingField(task, def.key),
      artifact: buildJiraArtifactSource({ currentKey, jiraIssueText, parsedValue: def.parsedValue }),
    })
  }
  return resolved
}

function buildProfileSources({ currentKey, relatedIssuesText, childSummaries }) {
  if (childSummaries.length === 0) return []
  return [
    {
      origin: 'related-issue-artifact',
      source: 'context/jira_related_issues_' + (currentKey || 'unknown') + '.md',
      source_sha256: sha256Hex(relatedIssuesText),
    },
  ]
}

export function normalizeSiblingMetadata({ task, jiraIssueText, relatedIssuesText }) {
  const currentKey = task?.feature_id || task?.primary_feature_id || null
  const parsedJira = parseJiraIssueFields(jiraIssueText || '')
  const resolved = resolveAllFields({ task, currentKey, jiraIssueText, parsedJira })

  const childSummaries = relatedIssuesText ? parseRelatedChildSummaries(relatedIssuesText) : []

  const profile = buildRetrievalProfile({
    currentKey,
    summary: resolved.feature_summary.value,
    labels: resolved.jira_labels.value,
    components: resolved.jira_components.value,
    childSummaries,
  })
  const hash = computeProfileHash(profile, { schemaVersion: SCHEMA_VERSION })

  const warnings = [
    resolved.feature_summary.warning,
    resolved.jira_labels.warning,
    resolved.jira_components.warning,
  ].filter(Boolean)
  if (profile.phrases.length === 0 && profile.distinctive_tokens.length === 0) {
    warnings.push('insufficient retrieval metadata')
  }

  const fieldProvenance = {
    schema_version: SCHEMA_VERSION,
    fields: {
      feature_summary: resolved.feature_summary.provenance,
      jira_labels: resolved.jira_labels.provenance,
      jira_components: resolved.jira_components.provenance,
    },
    profile,
    profile_sources: buildProfileSources({ currentKey, relatedIssuesText, childSummaries }),
    profile_hash: hash,
  }

  const taskPatch = {
    feature_summary: resolved.feature_summary.value,
    jira_labels: resolved.jira_labels.value,
    jira_components: resolved.jira_components.value,
    sibling_retrieval_metadata: fieldProvenance,
  }

  return { taskPatch, fieldProvenance, profile, profileHash: hash, warnings }
}
