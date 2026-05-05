import { join } from 'node:path'

export function assertSafeUnitName(id, label) {
  if (!id || /[/\\]/.test(id) || id.split(/[/\\]/).includes('..')) {
    throw new Error(`Invalid ${label} "${id}": must not contain path separators or '..'`)
  }
}

export function objectContainerDir(runDir, objectName) {
  assertSafeUnitName(objectName, 'objectName')
  return join(runDir, 'objects', objectName)
}

export function scenarioContainerDir(runDir, scenarioId) {
  assertSafeUnitName(scenarioId, 'scenarioId')
  return join(runDir, 'scenarios', scenarioId)
}

export function unitResultPath(unitDir) { return join(unitDir, 'result.json') }
export function unitMetaPath(unitDir) { return join(unitDir, 'meta.json') }
export function unitUsagePath(unitDir) { return join(unitDir, 'usage.json') }
export function unitScreenshotsDir(unitDir) { return join(unitDir, 'screenshots') }
