// Runtime setup contract: every requested source family must have exactly
// one well-formed runtime-setup entry (approved skill, pass status,
// availability/auth validation, a primary/supporting classification). Split
// out of contextRules.mjs, which remains a re-export facade for every name
// that used to live here.
import { getApprovedSourceRule, normalizeSourceFamily, getField, normalizeSkillName, normalizeStatus, isApprovedSkill } from './contextSourcePolicy.mjs'

function hasTruthyFlag(record, camelKey, snakeKey) {
  const value = getField(record, camelKey, snakeKey);
  if (typeof value === 'boolean') return value;
  const normalized = normalizeStatus(value);
  return ['true', 'yes', 'y', '1', 'pass', 'passed', 'ok'].includes(normalized);
}

function hasNonEmptyField(record, camelKey, snakeKey) {
  return String(getField(record, camelKey, snakeKey) || '').trim().length > 0;
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null || value === '') return [];
  return [value];
}

function getClassifications(entry) {
  return asArray(
    getField(entry, 'referenceClassifications', 'reference_classifications')
  ).map((item) => String(item || '').trim().toLowerCase()).filter(Boolean);
}

function includesClassification(entry, classification) {
  return getClassifications(entry).includes(String(classification || '').trim().toLowerCase());
}

// Indexes setupEntries by source family, flagging missing/duplicate source
// families and noting whether any entry declared a primary/supporting
// classification (the two run-wide invariants checked after the loop).
function indexSetupEntries(setupEntries) {
  const failures = [];
  const normalizedEntries = new Map();
  let sawPrimary = false;
  let sawSupporting = false;

  for (const entry of setupEntries) {
    const sourceFamily = normalizeSourceFamily(getField(entry, 'sourceFamily', 'source_family'));
    if (!sourceFamily) {
      failures.push('Runtime setup entry missing source family.');
      continue;
    }
    if (normalizedEntries.has(sourceFamily)) {
      failures.push(`Duplicate runtime setup entry for source family: ${sourceFamily}`);
      continue;
    }
    normalizedEntries.set(sourceFamily, entry);

    if (includesClassification(entry, 'primary')) sawPrimary = true;
    if (includesClassification(entry, 'supporting')) sawSupporting = true;
  }

  return { normalizedEntries, failures, sawPrimary, sawSupporting };
}

// Per-requested-source-family checks against an entry already known to
// exist and have an approved rule (both checked by the caller).
function requestedSetupEntryFailures(sourceFamily, entry, expectedRule) {
  const failures = [];
  const approvedSkill = normalizeSkillName(getField(entry, 'approvedSkill', 'approved_skill'));
  if (!isApprovedSkill(expectedRule, approvedSkill)) {
    failures.push(
      `Source family ${sourceFamily} must use one of [${expectedRule.approvedSkills.join(', ')}], got ${approvedSkill || 'none'}`
    );
  }

  if (normalizeStatus(entry.status) !== 'pass') {
    failures.push(`Runtime setup for ${sourceFamily} must have pass status.`);
  }

  if (expectedRule.requiresAvailabilityValidation && !hasNonEmptyField(entry, 'availabilityValidation', 'availability_validation')) {
    failures.push(`Runtime setup for ${sourceFamily} must record how availability was validated.`);
  }

  if (expectedRule.requiresAuthValidation && !hasNonEmptyField(entry, 'authValidation', 'auth_validation')) {
    failures.push(`Runtime setup for ${sourceFamily} must record how auth/access was validated.`);
  }

  if (expectedRule.requiresAvailabilityValidation && !hasTruthyFlag(entry, 'routeApproved', 'route_approved')) {
    failures.push(`Runtime setup for ${sourceFamily} must explicitly mark the canonical route as approved.`);
  }

  const classifications = getClassifications(entry);
  if (classifications.length === 0) {
    failures.push(`Runtime setup for ${sourceFamily} must classify references as primary and/or supporting.`);
  }
  const invalidClassifications = classifications.filter((item) => !['primary', 'supporting'].includes(item));
  if (invalidClassifications.length > 0) {
    failures.push(`Runtime setup for ${sourceFamily} has invalid classifications: ${invalidClassifications.join(', ')}.`);
  }
  return failures;
}

export function evaluateRuntimeSetup({ requestedSourceFamilies = [], setupEntries = [] }) {
  const requested = requestedSourceFamilies.map(normalizeSourceFamily).filter(Boolean);
  const indexed = indexSetupEntries(setupEntries);
  const failures = [...indexed.failures];

  for (const sourceFamily of requested) {
    const expectedRule = getApprovedSourceRule(sourceFamily);
    const entry = indexed.normalizedEntries.get(sourceFamily);
    if (!entry) {
      failures.push(`Missing runtime setup entry for source family: ${sourceFamily}`);
      continue;
    }
    if (!expectedRule) {
      failures.push(`No approved source rule defined for source family: ${sourceFamily}`);
      continue;
    }
    failures.push(...requestedSetupEntryFailures(sourceFamily, entry, expectedRule));
  }

  if (!indexed.sawPrimary) {
    failures.push('Runtime setup must identify at least one primary reference across requested sources.');
  }

  return {
    ok: failures.length === 0,
    failures,
    hasSupportingArtifacts: indexed.sawSupporting,
  };
}
