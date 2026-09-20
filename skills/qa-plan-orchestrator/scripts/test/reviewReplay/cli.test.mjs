import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { buildSpineCoverageReceipt, canonicalJsonBytes, sha256 } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'

const cli = new URL('../../plan-review-replay.mjs', import.meta.url).pathname
const canonical = `- Core Functional Flows
    - Save behavior
        * <P1> Saves filter
            - Open the report and choose Save Filter.
                - Saved filter: appears in the destination folder.
`
const malformed = canonical.replace('        * <P1>', '    * <P1>')

async function json(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, canonicalJsonBytes(value))
}

async function verificationWorkspace(planText) {
  const root = await mkdtemp(join(tmpdir(), 'replay-cli-'))
  const outputDir = join(root, 'out')
  const packet = join(outputDir, 'authority', 'spine-packet')
  const values = {
    source_manifest: { schema: 'qpo-spine-source-manifest/v1', feature_id: 'TEST-1', sources: [] },
    obligations: { schema: 'qpo-spine-source-obligations/v1', feature_id: 'TEST-1', source_manifest_sha256: '', sources: [], obligations: [] },
    bindings: { bindings: [] }, spine: { feature_key: 'TEST-1', dimensions: [], interactions: [] },
    decision_snapshot: { presence: 'present', decisions: {} },
  }
  values.obligations.source_manifest_sha256 = sha256(canonicalJsonBytes(values.source_manifest))
  values.source_review = { feature_id: 'TEST-1', status: 'accepted', source_manifest_sha256: values.obligations.source_manifest_sha256,
    obligations_sha256: sha256(canonicalJsonBytes(values.obligations)), source_dispositions: [], missing_families: [], findings: [] }
  const reviewFields = { source_manifest: 'source_manifest_sha256', obligations: 'obligations_sha256', bindings: 'bindings_sha256',
    spine: 'spine_sha256', decision_snapshot: 'decisions_sha256', source_review: 'source_review_sha256' }
  values.spine_review = { feature_id: 'TEST-1', status: 'accepted', ...Object.fromEntries(Object.entries(reviewFields)
    .map(([role, field]) => [field, sha256(canonicalJsonBytes(values[role]))])) }
  const artifacts = {}
  for (const [role, value] of Object.entries(values)) {
    const path = `context/${role}.json`
    const bytes = canonicalJsonBytes(value)
    await json(join(packet, path), value)
    artifacts[role] = { path, bytes }
  }
  const receipt = buildSpineCoverageReceipt({ featureId: 'TEST-1', artifacts })
  await json(join(packet, 'context', 'receipt.json'), receipt)
  const brief = { risks: [] }
  await writeFile(join(outputDir, 'qa_plan_review_candidate.md'), planText)
  await json(join(outputDir, 'spine_mapping.json'), {})
  await json(join(outputDir, 'coverage_brief_candidate.json'), brief)
  await json(join(outputDir, 'evidence-manifest.json'), {
    schema: 'qa-plan-review-replay-evidence/v1', feature_id: 'TEST-1', frozen_files: [],
    spine_receipt: { path: 'authority/spine-packet/context/receipt.json', packet_root: 'authority/spine-packet' },
    rebuilt_brief: { path: 'coverage_brief_candidate.json', sha256: sha256(canonicalJsonBytes(brief)) },
  })
  const source = join(root, 'source', 'evidence.md')
  await mkdir(dirname(source), { recursive: true })
  await writeFile(source, 'immutable source\n')
  await json(join(outputDir, 'replay_state.json'), { schema: 'qa-plan-review-replay-state/v1', phase: 'draft-dispatch-ready',
    feature_id: 'TEST-1', reviewer_source: { root: dirname(source), path: 'evidence.md', sha256: sha256('immutable source\n') } })
  const guard = join(root, 'guard.mjs')
  await writeFile(guard, `import childProcess from 'node:child_process'\nimport { appendFileSync } from 'node:fs'\nimport { syncBuiltinESMExports } from 'node:module'\nconst deny = (name) => () => { appendFileSync(process.env.REPLAY_GUARD_MARKER, name + '\\n'); throw new Error('forbidden ' + name) }\nfor (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) childProcess[name] = deny(name)\nsyncBuiltinESMExports()\nglobalThis.fetch = deny('fetch')\n`)
  return { root, outputDir, source, guard, marker: join(root, 'worker-network-invoked') }
}

function runVerify(fixture) {
  return spawnSync(process.execPath, [cli, 'verify', '--output-dir', fixture.outputDir], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, NODE_OPTIONS: `--import=${pathToFileURL(fixture.guard).href}`, REPLAY_GUARD_MARKER: fixture.marker },
  })
}

describe('plan review replay CLI', () => {
  it('rejects unknown commands without launching a worker', () => {
    const result = spawnSync(process.execPath, [cli, 'unknown'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/Usage:/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/node_modules|Cannot find module/)
  })

  it('persists a confined failure receipt for a malformed candidate without worker or network invocation', async () => {
    const fixture = await verificationWorkspace(malformed)
    const before = await readFile(fixture.source, 'utf8')
    const result = runVerify(fixture)

    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/SCENARIO_(HIERARCHY|CONSUMER_MISMATCH)/)
    const receipt = JSON.parse(await readFile(join(fixture.outputDir, 'verification.json'), 'utf8'))
    expect(receipt.status).toBe('mechanical_fail')
    expect(await readFile(fixture.source, 'utf8')).toBe(before)
    expect(await readdir(fixture.root).then((rows) => rows.sort())).toEqual(['guard.mjs', 'out', 'source'])
  })

  it('persists complete canonical identities with pending semantics and no worker or network invocation', async () => {
    const fixture = await verificationWorkspace(canonical)
    const result = runVerify(fixture)

    expect(result.status).toBe(0)
    expect(result.stdout).toBe('mechanical_pass\n')
    const receipt = JSON.parse(await readFile(join(fixture.outputDir, 'verification.json'), 'utf8'))
    expect(receipt).toMatchObject({ status: 'mechanical_pass', semantic_review_status: 'pending',
      scenario_identity_comparison: { matches: true } })
    expect(receipt.scenario_identity_comparison.expected).toEqual(receipt.scenario_identity_comparison.actual)
    expect(receipt.scenario_identity_comparison.expected).toHaveLength(1)
    expect(await readdir(fixture.root).then((rows) => rows.sort())).toEqual(['guard.mjs', 'out', 'source'])
  })
})
