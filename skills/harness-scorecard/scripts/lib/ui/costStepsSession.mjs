// The null-aware sum the cost views share (Cost by step, the Formal and Defect verify tabs, Cost by feature).
// Pure. Unknown stays unknown: one null or missing value nulls the sum, never 0. The session view that lived
// here (a session-usage row split across functions) went with the session rows (SPEC-records-only, T41).
export const sumOrNull = (values) => (values.some((v) => v === null || v === undefined) ? null : values.reduce((a, b) => a + b, 0))
