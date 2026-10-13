import { afterEach } from 'vitest'
import { readFileSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { digestBytes, digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { resolveFix } from '../../../../../fix-tracker/scripts/lib/resolve.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
export const repoRoot = fileURLToPath(new URL('../../../../../../', import.meta.url))
export const topology = JSON.parse(readFileSync(new URL('../../../../../fix-tracker/config/topology.json', import.meta.url), 'utf8'))
export const target = { artifact: 'image-99', environment: 'isolated-library', configuration: 'test-config' }
export const rootPr = number => ({ owner: 'mstr-kiai', repo: 'web-dossier', number })
export const fixId = number => 'mstr-kiai/web-dossier#' + number
export const input = () => ({ apiVersion: 'q4-workflow/v1', sourceKey: 'containment:request-1', actor: 'operator',
  permitted: true, workId: 'work-one', jiraKey: 'TEST-1', symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds',
  scope: 'agreed-prompt-scope', target, trackedFixes: [fixId(1), fixId(2)],
  checks: ['repro', 'regression'].map((id, index) => ({ id, required: true, applicable: true,
    purpose: index ? 'regression' : 'original-symptom', oracle: 'Prompt succeeds', applicabilitySource: 'agreed-checks' })) })
export function setup() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-containment-')); roots.push(root)
  return { root, store: createEvidenceStore({ fixtureRoot: root }), clock: () => '2026-10-13T10:00:00+08:00',
    executor: async check => observation(check) }
}
export function observation(check, status = 'pass') {
  const content = 'Sanitized observation: ' + check.id
  return { status, observed: 'Prompt succeeds', target,
    evidence: [{ content, sanitized: true, sha256: digestBytes(content), target }] }
}
export async function resolvedFix(number, { missingImage = false, uncorrelated = false } = {}) {
  const fix = await resolveFix({ rootPr: rootPr(number), topology, deps: {
    github: { prView: () => ({ merged: true, mergedAt: '2026-10-12T00:00:00Z', baseRefName: 'm2021', mergeCommit: 'fix-' + number }),
      commitContains: (_repo, ancestor, descendant) => !uncorrelated && ancestor === 'fix-' + number && descendant === 'fix-' + number,
      fileAtRef: () => JSON.stringify({ dependencies: { 'web-dossier': { commit_hash: 'fix-' + number, version: 'war-7' } } }) },
    jenkins: { listBuildRows: job => job.includes('stage-1-dev') ? [
      { number: 10, result: 'SUCCESS', version: 'war-7', checkoutSha: 'fix-' + number },
      { number: 11, result: 'RUNNING', version: 'war-8', checkoutSha: 'fix-' + number },
      { number: 12, result: 'FAILURE', version: 'war-9', checkoutSha: 'fix-' + number },
    ] : missingImage ? [] : [{ number: 99, result: 'SUCCESS', version: 'image-99', checkoutSha: 'container-99' }] },
  } })
  return { id: fixId(number), resolved: fix, applicability: { state: 'known', applicable: true, sourceId: 'route-applicability',
    sha256: digestBytes('sanitized applicability'), rootPr: rootPr(number), releaseLine: 'm2021', jiraKey: 'TEST-1',
    target, scope: 'agreed-prompt-scope', targetId: 'web-dossier-image', matchNumber: 99 } }
}
export function supplied(fixes, status = 'complete') {
  return { fixes, receipt: { sourceId: 'retained-fix-tracker', kind: 'fix-tracker', status,
    presence: fixes.length ? 'successful-with-results' : 'successfully-empty', coverage: 'Declared roots and route terminal targets',
    asOf: '2026-10-13T09:00:00+08:00', extractedAt: '2026-10-13T09:05:00+08:00', snapshotDigest: digestValue(fixes) } }
}
