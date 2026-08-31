import { basename } from 'node:path'
import { loadContractFixture } from '../../contract/loadFixture.mjs'

export const SIX_CASE_CONTRACT = loadContractFixture('v2-six-case')

export const SPEC = SIX_CASE_CONTRACT.spec_paths[0]
export const CONFIG = SIX_CASE_CONTRACT.config_path
export const GRID = 'tests/wdio/pageObjects/report/ReportGrid.js'
export const ROOT_CONFIG = 'tests/wdio/specs/regression/config/reportEditor/root.config.xml'

function actionAnchor(item, index, step) {
  return `${item.id} action ${index}: ${step.action}`
}

function expectedAnchor(item, index, step) {
  return `${item.id} expected ${index}: ${step.expected}`
}

function cleanupAnchor(item, index, text) {
  return `${item.id} cleanup ${index}: ${text}`
}

export function completeSixCaseReceipt(contract = SIX_CASE_CONTRACT) {
  return {
    version: 'author-coverage-receipt/v1',
    cases: contract.selected_cases.map((item) => ({
      id: item.id,
      steps: item.procedure.steps.map((step, index) => ({
        index,
        action: { path: SPEC, anchor: actionAnchor(item, index, step) },
        expected: { path: GRID, anchor: expectedAnchor(item, index, step) },
      })),
      cleanup: item.procedure.cleanup.map((text, index) => ({
        index,
        path: SPEC,
        anchor: cleanupAnchor(item, index, text),
      })),
    })),
  }
}

export function sixCaseFileTexts(contract = SIX_CASE_CONTRACT, receipt = completeSixCaseReceipt(contract)) {
  const specChunks = []
  const gridChunks = ['getFooterText', 'validateFooterOracle', 'Last Updated']
  for (const row of receipt.cases) {
    for (const step of row.steps) {
      if (step.action.path === SPEC) specChunks.push(step.action.anchor)
      if (step.action.path === GRID) gridChunks.push(step.action.anchor)
      if (step.expected.path === SPEC) specChunks.push(step.expected.anchor)
      if (step.expected.path === GRID) gridChunks.push(step.expected.anchor)
    }
    for (const item of row.cleanup) {
      if (item.path === SPEC) specChunks.push(item.anchor)
      if (item.path === GRID) gridChunks.push(item.anchor)
    }
  }
  const ids = contract.selected_cases.map((item) => item.id).join(' ')
  return {
    [CONFIG]: `${ids} ${basename(SPEC)}`,
    [SPEC]: specChunks.join('\n'),
    [GRID]: gridChunks.join('\n'),
    [ROOT_CONFIG]: ids,
  }
}
