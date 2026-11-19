// Test helper: a scratch data root holding the qa-review golden example run as an automation-review
// run folder (output/automation-review/afternoon/2026-11-20), plus builders for hand records and
// registry lines. Real temp dirs; nothing outside them is touched.
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { EXAMPLE_RUN_DIR } from '../../../../../../lib/qa-review/tests/fixtures/exampleRun.mjs'

export const RUN = 'afternoon:2026-11-20'
export const CASE = Object.freeze({
  prod: `${RUN}:wdio-jenkins:LibraryHomePage_WDIO:TC99187_04`,
  script: `${RUN}:wdio-jenkins:DossierAuthoring_WDIO:BCIN-152_01`,
  known: `${RUN}:wdio-jenkins:DossierAuthoring_WDIO:BCIN-7840_10`,
  job: `${RUN}:wdio-jenkins:ReportEditor_WDIO:ReportEditor_WDIO#job`,
})

export const makeRoot = () => mkdtempSync(join(tmpdir(), 'hs-areview-'))
export const areviewDir = (root) => join(root, 'output', 'automation-review')
export const runDir = (root, profile = 'afternoon', folder = '2026-11-20') => join(areviewDir(root), profile, folder)
export const registryFile = (root, name) => join(areviewDir(root), 'registry', name)

export const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`)
}

export const writeLines = (path, values) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, values.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join('\n') + '\n')
}

/** The example run copied in as a rendered run (run.json state re-rendered). */
export const withExampleRun = (root) => {
  cpSync(EXAMPLE_RUN_DIR, runDir(root), { recursive: true })
  writeJson(join(runDir(root), 'run.json'), { apiVersion: 'automation-review/v1', runId: RUN, state: 're-rendered' })
  return root
}

export const handRecord = (caseId, verdict, extra = {}) => ({
  apiVersion: 'automation-review/v1', kind: 'HandResult', caseId, verdict, class: null, when: '2026-11-21', jira: null,
  status: 'checked', agentVerdict: verdict, errors: [], violations: [], siblings: [], attempts: [], actionsPerformed: [], notes: '', ...extra,
})

export const clearance = (call, attribution = 'test-changed-only', over = {}) => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: call.slice(RUN.length + 1), settles: call, event: 'clearance',
  value: {
    call, callClass: 'POSSIBLE PROD', failRun: RUN, passRun: 'afternoon:2026-11-22',
    failCommit: '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e', passCommit: '1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e',
    specChanged: ['tests/wdio/specs/a.spec.js'], productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' }, attribution,
  },
  observedAt: '2026-11-22T05:00:00Z', source: { kind: 'review-run', ref: 'afternoon:2026-11-22' }, ...over,
})

export const stamp = (skill, sessionId) => ({ schema: 1, skill, runtime: 'claude', sessionId, startedAt: '2026-11-20T01:00:00.000Z', endedAt: '2026-11-20T01:20:00.000Z' })
