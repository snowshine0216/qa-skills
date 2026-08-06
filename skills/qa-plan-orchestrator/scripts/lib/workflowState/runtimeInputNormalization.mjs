// Environment/input parsing and normalization (Batch 4 extraction from workflowState.mjs).
//
// Pure normalization helpers for task fields sourced from CLI args/env vars, plus the
// eval-fixture provenance policy that decides which issue types stay excluded across
// resumed runs.
import { DEFAULT_SUPPORTING_ISSUE_POLICY } from './workflowStateDefaults.mjs'

export function normalizeRequestedSourceFamilies(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim().toLowerCase()).filter(Boolean)
  }
  return String(value || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}

export function parseExcludedIssueTypes(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function normalizeSupportingIssuePolicy(task = {}) {
  const policy = String(task.supporting_issue_policy || '').trim()
  return policy || DEFAULT_SUPPORTING_ISSUE_POLICY
}

function normalizeExcludedIssueTypes(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean)
  }
  return parseExcludedIssueTypes(value)
}

export function buildEvalFixtureProvenance(task = {}, env = process.env, previous = null) {
  const previousMode = Boolean(previous?.eval_fixture_mode)
  const evalFixtureMode = previousMode || String(env.EVAL_FIXTURE_MODE || '').trim() === '1'
  const configuredExcludedIssueTypes = parseExcludedIssueTypes(env.EVAL_EXCLUDE_ISSUE_TYPES)
  const previousExcludedIssueTypes = normalizeExcludedIssueTypes(previous?.excluded_issue_types)
  const effectiveExcludedIssueTypes = configuredExcludedIssueTypes.length > 0
    ? configuredExcludedIssueTypes
    : (evalFixtureMode
        ? (previousExcludedIssueTypes.length > 0 ? previousExcludedIssueTypes : ['Defect'])
        : previousExcludedIssueTypes)
  return {
    eval_fixture_mode: evalFixtureMode,
    excluded_issue_types: effectiveExcludedIssueTypes,
    supporting_issue_policy: normalizeSupportingIssuePolicy(task),
  }
}

export function ensureRequestedSourceFamilies(task) {
  const requested = normalizeRequestedSourceFamilies(task.requested_source_families)
  const normalized = requested.length > 0 ? requested : ['jira']
  if (String(task.seed_confluence_url || '').trim() && !normalized.includes('confluence')) {
    normalized.push('confluence')
  }
  const hasFigmaEvidence = String(task.seed_figma_url || '').trim()
    || String(task.provided_figma_frames_manifest || '').trim()
  if (hasFigmaEvidence && !normalized.includes('figma')) {
    normalized.push('figma')
  }
  task.requested_source_families = normalized
}

export function normalizeIssueKeys(value) {
  const raw = Array.isArray(value)
    ? value
    : String(value || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  return [...new Set(raw.map((item) => String(item || '').trim().toUpperCase()).filter(Boolean))]
}

export function normalizeTopics(value) {
  const topics = Array.isArray(value) ? value : []
  return [...new Set(topics.map((item) => String(item || '').trim()).filter(Boolean))]
}

export { stampPhase5aReviewSeedEnabled } from '../promptDrafting/phase5aReviewSeedEnv.mjs'

