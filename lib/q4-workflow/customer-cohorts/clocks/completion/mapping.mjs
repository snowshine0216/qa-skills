export const STATUS_MAPPING_VERSION = 'customer-defect-trends-status-mapping/v1'

export function defaultStatusMapping() {
  return {
    schemaVersion: STATUS_MAPPING_VERSION,
    id: 'status-mapping-v1',
    doneStatusNames: ['Done'],
  }
}

export function doneStatusNameSet(mapping = defaultStatusMapping()) {
  const names = mapping?.doneStatusNames
  const doneNames = Array.isArray(names) ? names : defaultStatusMapping().doneStatusNames
  return new Set(doneNames)
}
