import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { FROZEN_EVIDENCE_FAMILIES } from '../../lib/frozenEvidence/manifestSchema.mjs'

const digest = (value) => createHash('sha256').update(value).digest('hex')

export function createFrozenBindFixture({
  asOf = '2026-07-20T00:00:00.000Z',
  capturedAt = '2026-08-08T13:13:32.000Z',
} = {}) {
  const root = mkdtempSync(join(tmpdir(), 'fqpo-frozen-bind-'))
  const runDir = join(root, 'run')
  const manifestPath = join(root, 'frozen-inputs', 'BCVE-6124', 'frozen-evidence-manifest.json')
  const source = '# BCVE-6124\n'
  const families = Object.fromEntries(FROZEN_EVIDENCE_FAMILIES.map((family) => [
    family,
    { status: 'not_applicable', reason: `${family} is outside this binding fixture` },
  ]))
  families.jira = {
    status: 'frozen',
    files: [{
      source_path: 'jira.md', target_path: 'context/jira_issue_BCVE-6124.md',
      byte_size: Buffer.byteLength(source), sha256: digest(source),
    }],
  }
  const manifest = {
    schema_version: 1, manifest_path: manifestPath, feature_id: 'BCVE-6124',
    lane: 'unified', trial: 7, as_of: asOf, qpo_commit: 'b'.repeat(40),
    captured_at: capturedAt, families,
  }
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(join(dirname(manifestPath), 'jira.md'), source)
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return { root, runDir, manifestPath, manifest }
}
