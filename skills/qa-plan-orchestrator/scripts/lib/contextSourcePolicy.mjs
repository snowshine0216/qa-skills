// Approved-source policy: which source families exist, what skill/route each
// one requires, and the small camelCase/snake_case-tolerant record readers
// every context-governance contract (runtime setup, spawn policy, evidence
// completeness) validates records against. Split out of contextRules.mjs,
// which remains a re-export facade for every name that used to live here.
export function normalizeIssueKey(key) {
  return String(key || '').trim().toUpperCase();
}

export const APPROVED_SOURCE_RULES = {
  jira: {
    approvedSkills: ['jira-cli'],
    allowsBrowserFetch: false,
    allowsGenericWebFetch: false,
    requiresDedicatedSpawn: true,
    requiresAvailabilityValidation: true,
    requiresAuthValidation: true,
  },
  confluence: {
    approvedSkills: ['confluence'],
    allowsBrowserFetch: false,
    allowsGenericWebFetch: false,
    requiresDedicatedSpawn: true,
    requiresAvailabilityValidation: true,
    requiresAuthValidation: true,
  },
  github: {
    approvedSkills: ['github'],
    allowsBrowserFetch: false,
    allowsGenericWebFetch: false,
    requiresDedicatedSpawn: true,
    requiresAvailabilityValidation: true,
    requiresAuthValidation: true,
  },
  figma: {
    approvedSkills: ['browser', 'approved_snapshot', 'browser-or-approved-local-snapshot'],
    allowsBrowserFetch: true,
    allowsGenericWebFetch: false,
    requiresDedicatedSpawn: true,
    requiresAvailabilityValidation: true,
    requiresAuthValidation: false,
  },
};

export function normalizeSourceFamily(sourceFamily) {
  return String(sourceFamily || '').trim().toLowerCase();
}

export function getApprovedSourceRule(sourceFamily) {
  return APPROVED_SOURCE_RULES[normalizeSourceFamily(sourceFamily)] || null;
}

// Reads either the camelCase or snake_case spelling of a field — governance
// records arrive from both hand-authored markdown (snake_case) and agent
// JSON output (camelCase).
export function getField(record, camelKey, snakeKey) {
  return record?.[camelKey] ?? record?.[snakeKey];
}

export function normalizeSkillName(value) {
  return String(value || '').trim().toLowerCase();
}

export function normalizeStatus(value) {
  return String(value || '').trim().toLowerCase();
}

export function isApprovedSkill(expectedRule, approvedSkill) {
  const normalized = normalizeSkillName(approvedSkill);
  return expectedRule.approvedSkills.includes(normalized);
}
