// Plain model-id check — PURE. A model id read from a transcript, cost-state or cache is kept only
// when it looks like a model id, so free text never rides into a ledger row under a model field.
// Shared by lib/run-trace/usage/assistantUsage.mjs and the harness-scorecard usage readers.

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@[\]-]{0,127}$/

export const INVALID_MODEL = '(invalid)'

export const isModelId = (v) => typeof v === 'string' && MODEL_ID.test(v)
