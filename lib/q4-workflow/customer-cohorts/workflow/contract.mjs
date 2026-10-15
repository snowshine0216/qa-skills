const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value))

function unsafeKeys(value) {
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.some(unsafeKeys)
  return !object(value) || Object.entries(value).some(([key, item]) =>
    ['__proto__', 'constructor', 'prototype'].includes(key) || unsafeKeys(item))
}

function issueShape(issue) {
  if (!object(issue) || typeof issue.key !== 'string' || !issue.key.trim()) return false
  if (issue.works != null && (!Array.isArray(issue.works) || issue.works.some(work => !object(work) || !work.id))) return false
  if (issue.investigations != null && !Array.isArray(issue.investigations)) return false
  if (issue.history != null && !object(issue.history)) return false
  if (issue.history?.pages != null && (!Array.isArray(issue.history.pages) || issue.history.pages.some(page =>
    !object(page) || (page.events != null && (!Array.isArray(page.events) || page.events.some(event =>
      !object(event) || (event.changes != null && !object(event.changes)))))))) return false
  return true
}

export function validateSnapshot(snapshot) {
  if (!object(snapshot) || unsafeKeys(snapshot) || snapshot.contract !== 'customer-cohorts/v1' || !Array.isArray(snapshot.issues) ||
    !object(snapshot.mapping) || !snapshot.mapping.version || !snapshot.sourceRules?.version || !object(snapshot.inventory) ||
    (snapshot.inventory.keys != null && !Array.isArray(snapshot.inventory.keys)) ||
    (snapshot.sources != null && (!Array.isArray(snapshot.sources) || snapshot.sources.some(source => !object(source)))) ||
    snapshot.issues.some(issue => !issueShape(issue))) {
    throw new Error('INVALID_CONTRACT')
  }
  return snapshot
}
