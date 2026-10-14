// Final-plan-layering contract: the canonical top-layer taxonomy and
// standard/conditional QA-checklist section definitions shared by every
// phase4a/phase4b/final-layering/standard-checklist validator. Extracted
// from qaPlanValidators.mjs (Batch 3B).

export const CANONICAL_TOP_LAYERS = [
  'EndToEnd',
  'Core Functional Flows',
  'X-Func',
  'Error Handling / Recovery',
  'Regression / Known Risks',
  'Compatibility',
  'Security',
  'i18n',
  'Accessibility',
  'Performance / Resilience',
  'Out of Scope / Assumptions',
];

export const STANDARD_QA_CHECKLIST_SECTIONS = ['Platform', 'Upgrade', 'Pendo'];
export const CONDITIONAL_QA_CHECKLIST_SECTIONS = [{ label: 'UI Responsive', condition: 'has_ui' }];
// ADR 0037: when the plan has UI these follow the canonical layers, in this order.
export const UI_CHECKLIST_SECTIONS = ['Platform', 'Upgrade', 'UI Responsive', 'Pendo'];
export const ALLOWED_TOP_LAYERS = [...CANONICAL_TOP_LAYERS, ...STANDARD_QA_CHECKLIST_SECTIONS, 'UI Responsive'];

// Required sub-items for always-present checklist sections.
// null means "any sub-item is acceptable" (version-range stub).
export const STANDARD_QA_CHECKLIST_REQUIRED_SUBITEMS = {
  Platform: ['Workstation'],
  Upgrade: null,
  Pendo: ['Analytics Tracking Verification'],
};
// Required sub-items for conditional checklist sections.
export const CONDITIONAL_QA_CHECKLIST_REQUIRED_SUBITEMS = {
  'UI Responsive': ['Mobile View', 'Tablet View'],
};
