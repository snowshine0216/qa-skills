// Risky-change flags reported by `run.sh scan` (ADR-0039 §5). Owned here since the
// qa-progress recorder that used to define them was retired (ADR-0052).
export const SAFETY_FLAGS = Object.freeze(['assertion_removed', 'assertion_loosened', 'wait_or_sleep_added', 'retry_added', 'test_skipped',
  'timeout_increased', 'product_code_touched'])
