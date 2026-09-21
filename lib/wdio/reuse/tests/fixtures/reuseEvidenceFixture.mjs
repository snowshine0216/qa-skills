import { createHash } from 'node:crypto'

export const OWNER = 'tests/wdio/pageObjects/report/ReportFilter.js'
export const SPEC = 'tests/wdio/specs/regression/reportFilter/example.spec.js'
export const SOURCE = 'export default class ReportFilter {\n  existingMethod() {}\n}\n'
const SHA = createHash('sha256').update(SOURCE).digest('hex')

export function contract() {
  return {
    version: 'wdio-author-contract/v2',
    declared_changes: [{ path: OWNER, action: 'modify' }],
    selected_cases: [{
      id: 'CASE_01',
      procedure: { steps: [
        { action: 'Open the filter', expected: 'The filter opens' },
        { action: 'Read API state', expected: 'The API state is unchanged' },
      ] },
    }],
  }
}

export function evidence() {
  return {
    version: 'wdio-page-object-reuse/v1',
    sourceRevision: 'a'.repeat(40),
    newPageObjectFiles: [],
    operations: [{
      id: 'open-filter',
      caseStepRefs: ['CASE_01#1'],
      behavior: 'Open the report filter without waiting for another panel',
      searches: ['rg -n openFilter tests/wdio/specs/regression/reportFilter'],
      similarSpecs: [{ path: SPEC, line: 1 }],
      candidates: [{
        path: OWNER,
        method: 'existingMethod',
        sourceSha256: SHA,
        compatibility: 'Owner matches; existing method lacks click-only behavior',
      }],
      decision: 'extend_existing',
      ownerPath: OWNER,
      method: 'openFilter',
      minimalChange: 'Add one click-only method to the existing owner',
      newSurfaceReason: '',
    }, {
      id: 'api-state',
      caseStepRefs: ['CASE_01#2'],
      behavior: 'API-only assertion; no browser owner applies',
      searches: [],
      similarSpecs: [],
      candidates: [],
      decision: 'not-applicable',
      ownerPath: '',
      method: '',
      minimalChange: '',
      newSurfaceReason: '',
    }],
  }
}

export function sources() {
  return {
    [OWNER]: {
      text: SOURCE, sha256: SHA,
      definitions: ['existingMethod'], parseError: null,
    },
    [SPEC]: {
      text: 'it("opens")\n', sha256: 'b'.repeat(64),
      definitions: [], parseError: null,
    },
  }
}

export const inventory = { wdio_paths: [OWNER, SPEC] }
