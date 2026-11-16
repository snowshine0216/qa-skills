// Risky-change flags reported by qa-wdio-fix-jobs `run.sh scan` (ADR-0039 §5) and read back by the
// harness scorecard. Shared since 2026-11-16; before that qa-wdio-fix-jobs owned them (ADR-0052).
export const SAFETY_FLAGS = Object.freeze(['assertion_removed', 'assertion_loosened', 'wait_or_sleep_added', 'retry_added', 'test_skipped',
  'timeout_increased', 'product_code_touched'])
