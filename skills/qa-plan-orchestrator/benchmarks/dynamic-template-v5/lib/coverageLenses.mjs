const LENSES = Object.freeze([
  ['bounded-recovery', 'Bounded failure and recovery', 'Error Handling / Recovery', 'Exercise controlled faults, retry, restart, queue pressure, and recovery integrity.'],
  ['personalization-state-contracts', 'Personalization and component-state contracts', 'Core Functional Flows', 'Cover eligible personalization, selector state, restoration, and source-named internal contracts.'],
  ['provider-consumer-atomicity', 'Provider-consumer and atomicity contracts', 'Core Functional Flows', 'Cover valid, omitted, malformed, compatible, and downstream-rejected request shapes without partial persistence.'],
  ['test-effectiveness', 'Test-effectiveness evidence', 'Regression / Known Risks', 'Disposition mutation effectiveness and a bounded exploratory charter.'],
  ['analytics-privacy', 'Analytics and privacy', 'Pendo', 'Require approved tracking or an explicit no-tracking decision without sensitive recipient content.'],
  ['rollout-rollback', 'Rollout and rollback', 'Regression / Known Risks', 'Cover canary monitoring, thresholds, post-deploy smoke, rollback, and restored behavior.'],
  ['release-governance', 'Release governance', 'Out of Scope / Assumptions', 'Bind results, defects, waivers, residual risks, owners, and go/no-go evidence.'],
  ['legacy-route-configuration', 'Legacy routes and configuration', 'Compatibility', 'Disposition BI Web, Workstation, History List, version-pair, empty-list, and serialization boundaries.'],
  ['locale-accessibility-resilience', 'Localization, accessibility, responsiveness, and resilience', 'i18n', 'Keep locale, accessibility, responsive, and resilience oracles separate and surface-specific.'],
].map(([id, title, canonical_layer, explanation]) => Object.freeze({ id, title, canonical_layer, explanation })))

export const coverageLenses = () => LENSES
