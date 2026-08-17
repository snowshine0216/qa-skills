import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFileAtomicExclusive } from '../../../../../../lib/json-io.mjs'
import { buildSourceSnapshot, validateSnapshot } from '../../../ablation-v4/lib/sourceSnapshot.mjs'
import { materializeFrozenEvidence } from '../../../../scripts/lib/frozenEvidence/materialize.mjs'
import { readFrozenManifestSnapshot } from '../../../../scripts/lib/frozenEvidence/manifestIO.mjs'

const SOURCE_RUN_ID = 'source-run'
const CAMPAIGN_REL = 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/dynamic-template-v5-replay/campaign.json'
const MANIFEST_REL = (caseId) => (
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/${caseId}/unified/source/trial-1.manifest.json`
)
const BCFR_FIGMA = '# Figma Metadata: BCFR-4963\n\nNo approved Figma design exists for BCFR-4963.\n'
const failure = (message) => { throw new Error(`REPLAY_ADAPTER: ${message}`) }

const xfAuditText = (caseId) => `${JSON.stringify({
  schema_version: 1,
  feature_key: caseId,
  reservoir_size: 0,
  verdicts: [],
  reservoir_status: 'empty',
}, null, 2)}\n`

const receiptText = ({ caseId, sha256 }) => `${JSON.stringify({
  feature_id: caseId,
  source_run_id: SOURCE_RUN_ID,
  sha256,
}, null, 2)}\n`

async function loadAllowedCases(repoRoot) {
  const config = JSON.parse(await readFile(join(repoRoot, CAMPAIGN_REL), 'utf8'))
  if (!Array.isArray(config.cases) || config.cases.length === 0) failure('sibling campaign has no cases')
  return config.cases
}

async function bindTrackedManifest(repoRoot, caseId) {
  const manifestPath = join(repoRoot, MANIFEST_REL(caseId))
  const observed = await readFrozenManifestSnapshot(manifestPath)
  return {
    manifestPath,
    manifestDigest: observed.manifestDigest,
    manifest: { ...observed.manifest, manifest_path: manifestPath },
  }
}

async function writeUnchangedOrCreate(path, text) {
  try {
    await writeFileAtomicExclusive(path, text)
    return
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
  }
  const existing = await readFile(path)
  if (!existing.equals(Buffer.from(text))) failure(`source-run drift: ${path}`)
}

async function writeLockWitnesses(sourceRunDir, caseId) {
  await writeUnchangedOrCreate(join(sourceRunDir, 'xf_audit.json'), xfAuditText(caseId))
  if (caseId === 'BCFR-4963') {
    await writeUnchangedOrCreate(join(sourceRunDir, 'context/figma_metadata_BCFR-4963.md'), BCFR_FIGMA)
  }
}

async function digestSourceRun(sourceRunDir, caseId) {
  const temp = await mkdtemp(join(tmpdir(), 'qpo-v5-replay-snapshot-'))
  try {
    const snapshot = await buildSourceSnapshot({ sourceRunDir, outputDir: temp, featureId: caseId })
    await validateSnapshot(snapshot, temp)
    return snapshot.sha256
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

export async function adaptReplaySourceRun({ caseId, repoRoot, outputRoot } = {}) {
  if (!caseId || !repoRoot || !outputRoot) failure('caseId, repoRoot, and outputRoot are required')
  const allowed = await loadAllowedCases(repoRoot)
  if (!allowed.includes(caseId)) failure(`unknown campaign case: ${caseId}`)
  const sourceRunDir = join(outputRoot, caseId, SOURCE_RUN_ID)
  await materializeFrozenEvidence({ snapshot: await bindTrackedManifest(repoRoot, caseId), runDir: sourceRunDir })
  await writeLockWitnesses(sourceRunDir, caseId)
  const sha256 = await digestSourceRun(sourceRunDir, caseId)
  await writeUnchangedOrCreate(join(outputRoot, caseId, 'source-run.receipt.json'), receiptText({ caseId, sha256 }))
  return { feature_id: caseId, source_run_id: SOURCE_RUN_ID, sha256 }
}
