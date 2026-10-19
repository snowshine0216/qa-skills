import { sha256Bytes } from '../../../../../../lib/canonical-json.mjs'

export const digest = (bytes) => sha256Bytes(bytes)
export const jsonBytes = (value) => JSON.stringify(value, null, 2) + '\n'
export function reject(code, detail = {}) {
  throw Object.assign(new Error(code), { code, ...detail })
}

// Never forward upstream messages/context: parser diagnostics may contain plan text.
export function safeDiagnostic(error) {
  const code = /^[A-Z][A-Z0-9_]+$/.test(error?.code) ? error.code : 'SYNC_VALIDATION_FAILED'
  return { code, ...(/^scenario-\d+--[A-Za-z0-9-]+--[A-Za-z0-9-]+$/.test(error?.unitId) ? { unit_id: error.unitId } : {}),
    ...(Number.isInteger(error?.lineNumber) ? { line_number: error.lineNumber } : {}),
    ...(/^[a-z0-9_-]+$/.test(error?.violationKind) ? { violation_kind: error.violationKind } : {}),
    ...(/^[a-z0-9-]+\.md$/.test(error?.shardFile) ? { shard_file: error.shardFile } : {}),
    ...(/^[a-f0-9]{64}$/.test(error?.sha256) ? { sha256: error.sha256 } : {}) }
}
