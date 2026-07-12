// Single source of truth for the deferred-evidence sentinel (ADR-0016 / AC-11).
// The phase-1 provisional Figma writer (promptBuilders.mjs) emits this token VERBATIM
// into figma_metadata_<featureId>.md; the --refine capture-arrival recognizer
// (captureArrivalRecognizer.mjs) keys its metadata-file exclusion on the SAME constant.
// One literal, imported by both — never a second literal that could drift.
export const DEFERRED_EVIDENCE_SENTINEL = 'DEFERRED EVIDENCE'
