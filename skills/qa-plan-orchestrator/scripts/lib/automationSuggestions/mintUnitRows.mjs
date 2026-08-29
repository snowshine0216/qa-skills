// PURE: unit-coverage suggestion rows from generator-visible patches.
import { cellText } from '../changeImpact/citeable.mjs'
import { repoForChangeId } from './githubRepo.mjs'
import { hasShapeCell, mintCases, mintSentinel } from './unitCases.mjs'
import {
  isImportOnlyDiff,
  isTypesOnlyPath,
  participatingFunctions,
} from './unitFunctions.mjs'
import {
  extractDiffGitPaths,
  extractFileDiffs,
  isImplementationSourcePath,
  isUnitTestPath,
} from './unitTestPaths.mjs'

const VISIBLE = new Set(['open', 'merged'])

function visibleRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter((row) => (
    VISIBLE.has(cellText(row?.state).toLowerCase())
  ))
}

function functionsForFile(file, row) {
  if (isTypesOnlyPath(file.path)) return ['—']
  const names = participatingFunctions(file.text, row)
  if (names.length) return names
  if (isImportOnlyDiff(file.text)) return []
  return ['—']
}

function rowForFunction(row, repo, file, name) {
  const cases = mintCases(row, file.text, name)
  if (!cases) return null
  return {
    change_id: cellText(row.change_id),
    repo,
    path: file.path,
    function: name,
    cases,
    sentinel: mintSentinel(row),
    state: cellText(row.state).toLowerCase(),
  }
}

function mintChange(row, patch, githubDiffText) {
  const paths = extractDiffGitPaths(patch)
  if (paths.some(isUnitTestPath)) return []
  if (!paths.some(isImplementationSourcePath) || !hasShapeCell(row)) return []
  const repo = repoForChangeId(githubDiffText, cellText(row.change_id))
  return extractFileDiffs(patch)
    .filter((file) => isImplementationSourcePath(file.path))
    .flatMap((file) => functionsForFile(file, row)
      .map((name) => rowForFunction(row, repo, file, name))
      .filter(Boolean))
}

export function mintUnitRows(rows, { patchesByChangeId = {}, githubDiffText = '' } = {}) {
  return visibleRows(rows).flatMap((row) => (
    mintChange(row, patchesByChangeId[cellText(row.change_id)] ?? '', githubDiffText)
  ))
}
