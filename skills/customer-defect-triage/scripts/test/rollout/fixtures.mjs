import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'

export const oid = 'b'.repeat(40)
export const tree = 'c'.repeat(40)
export const PROJECT_KEYS = Object.freeze(['BCDA', 'BCED', 'BCFR', 'BCIN', 'BCVE'])
export const PRESERVED_FIELDS = Object.freeze([
  'journalsPreserved', 'outboxesPreserved', 'receiptsPreserved', 'cursorsPreserved',
  'reconciliationPreserved', 'retentionHoldsPreserved', 'auditAccessPreserved', 'lastKnownGoodPreserved',
])
export const FIXTURE_PATH = fileURLToPath(new URL('../fixtures/rollout-state-machine.json', import.meta.url))
export const REAL_APPROVALS = Object.freeze({
  support: '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/approvals/support-actor-allowlist.json',
  roster: '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json',
  operator: '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json',
})
export const runtime = {
  currentCommit: () => oid,
  currentTree: () => tree,
  now: () => '2026-08-14T12:00:00.000Z',
}

export const tempDir = (label) => mkdtemp(join(tmpdir(), `rollout-${label}-`))
export const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
export const readText = async (path) => readFile(path, 'utf8')

export const writeBytes = async (path, bytes) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, bytes)
  return bytes
}

export const writeJson = async (path, value) => {
  const bytes = `${JSON.stringify(value, null, 2)}\n`
  await writeBytes(path, bytes)
  return { path, bytes, sha256: sha256(bytes) }
}

export const POLICY = Object.freeze({
  schemaVersion: 'customer-defect-triage/real-rollout-policy/v1',
  approvedBy: 'xuyin',
  sourcePolicyVersion: 'v1',
  rosterPolicyVersion: 'v1',
  operatorPolicyVersion: 'v1',
  redactionProfileVersion: 'redaction-v1',
  completenessRequired: true,
  quarantineRequired: true,
  approvedAt: '2026-08-09T00:00:00Z',
})

const hex64 = (digit) => digit.repeat(64)

export const approvalStub = (kind, versionKey, version = 'v1') => {
  if (kind === 'support-actor-allowlist') {
    return { decision: 'approved', approvedBy: 'xuyin', registryHash: hex64('a') }
  }
  if (kind === 'final-eligible-roster') {
    return { approvedBy: 'xuyin', rosterPolicyVersion: hex64('b') }
  }
  if (kind === 'operator-directory') {
    return { decision: 'approved', reviewedBy: 'xuyin', directorySha256: hex64('c') }
  }
  return { kind, [versionKey]: version }
}

const jenkins = (runId, buildNumber) => ({
  jenkinsAuthority: 'jenkins-controller-api/v1',
  jenkinsControllerUrl: 'https://jenkins.example.invalid',
  jenkinsJobFullName: 'customer-defect-triage/rollout',
  jenkinsBuildNumber: buildNumber,
  jenkinsBuildUrl: `https://jenkins.example.invalid/job/customer-defect-triage/job/rollout/${runId}`,
})

const runPair = (runId, startedAt, endedAt, buildNumber, extraReceipt = {}) => {
  const base = { candidateCommit: oid, candidateTree: tree, versionBundleSha256: null }
  const manifest = {
    runId, trigger: 'jenkins', sourceKind: 'real_scheduled_rollout', scheduledAt: startedAt,
    jenkinsQueueId: `${runId}-queue`, ...jenkins(runId, buildNumber), ...base,
  }
  const receipt = {
    runId, sourceKind: 'real_scheduled_rollout', status: 'completed', startedAt, endedAt,
    manifestSha256: null, ...jenkins(runId, buildNumber),
    completeness: { complete: true },
    redaction: { profileVersion: 'redaction-v1', passed: true },
    quarantine: { required: false, findingCount: 0 },
    ...extraReceipt,
  }
  return { manifest, receipt }
}

const bindRun = (pair, bundleSha) => {
  const manifest = { ...pair.manifest, versionBundleSha256: bundleSha }
  const receipt = { ...pair.receipt, versionBundleSha256: bundleSha, manifestSha256: sha256(canonicalJson(manifest)) }
  return { manifest, receipt }
}

export const scheduledOf = ({ manifest, receipt }) => ({
  runId: manifest.runId,
  manifestSha256: sha256(canonicalJson(manifest)),
  receiptSha256: sha256(canonicalJson(receipt)),
})

const candidateDoc = (schema, phase, bundleSha, extra) => ({
  schemaVersion: `customer-defect-triage/${schema}/v1`,
  candidateCommit: oid,
  candidateTree: tree,
  phase,
  versionBundleSha256: bundleSha,
  ...extra,
})

export const payloadMarkdown = (commit = oid, treeOid = tree) => [
  `candidateCommit: ${commit}`,
  `candidateTree: ${treeOid}`,
  'status: green',
  '# Canary Delivery Payloads',
  '## Teams hourly',
  '## Teams daily',
  '## Feishu daily',
].join('\n')

const deliveryKind = (kind, payloadSha) => {
  const receiptId = `${kind}-receipt`
  const deliveryRecord = {
    schemaVersion: 'customer-defect-triage/channel-delivery-evidence/v1',
    deliveryKind: kind, receiptId, delivered: true, payloadSha256: payloadSha,
  }
  const deliverySha256 = sha256(canonicalJson(deliveryRecord))
  const inclusionRecord = {
    schemaVersion: 'customer-defect-triage/channel-inclusion-evidence/v1',
    deliveryKind: kind, receiptId, included: true, deliverySha256,
  }
  return { kind, receiptId, deliveryRecord, inclusionRecord, deliverySha256, payloadSha }
}

export const realLayout = (root) => ({
  root,
  bundle: join(root, 'version-bundle.json'),
  policy: join(root, 'policy', 'approval.json'),
  jenkinsManifest: join(root, 'jenkins', 'run-manifest.json'),
  jenkinsReceipt: join(root, 'jenkins', 'run-receipt.json'),
  shadow: {
    scope: join(root, 'shadow', 'scope.json'),
    window: join(root, 'shadow', 'window.json'),
    evidence: join(root, 'shadow', 'evidence-manifest.json'),
    approval: join(root, 'shadow', 'approval.json'),
  },
  canary: {
    scope: join(root, 'canary', 'scope.json'),
    window: join(root, 'canary', 'window.json'),
    evidence: join(root, 'canary', 'evidence-manifest.json'),
    approval: join(root, 'canary', 'approval.json'),
    teamsHourly: join(root, 'canary', 'delivery', 'teams-hourly-receipt.json'),
    teamsDaily: join(root, 'canary', 'delivery', 'teams-daily-receipt.json'),
    feishuDaily: join(root, 'canary', 'delivery', 'feishu-daily-receipt.json'),
    payloads: join(root, 'canary', 'delivery', 'rendered-payloads.md'),
    inclusion: join(root, 'canary', 'delivery', 'inclusion-reconciliation.json'),
  },
  rollback: {
    receipt: join(root, 'rollback-rehearsal', 'receipt.json'),
    approval: join(root, 'rollback-rehearsal', 'approval.json'),
  },
  cutover: join(root, 'cutover', 'approval.json'),
  verification: join(root, 'verification'),
})

export const seedRealInputs = async (root, options = {}) => {
  const paths = realLayout(root)
  const bundle = options.bundle ?? { schemaVersion: 'customer-defect-triage/rollout-version-bundle/v1', id: 'promoted' }
  const writtenBundle = await writeJson(paths.bundle, bundle)
  const bundleSha = writtenBundle.sha256
  const policy = await writeJson(paths.policy, options.policy ?? POLICY)
  const payload = options.payload ?? payloadMarkdown()
  await writeBytes(paths.canary.payloads, payload)
  const payloadSha = sha256(payload)
  const kinds = ['teams-hourly', 'teams-daily', 'feishu-daily'].map((kind) => deliveryKind(kind, payloadSha))
  const shadowRun = bindRun(runPair('shadow-scheduled-run', '2026-08-10T00:00:00Z', '2026-08-10T01:00:00Z', 101), bundleSha)
  const canaryRun = bindRun(runPair('canary-scheduled-run', '2026-08-10T02:00:00Z', '2026-08-10T03:00:00Z', 102), bundleSha)
  const deliveryRun = bindRun(runPair('canary-delivery', '2026-08-10T02:00:00Z', '2026-08-10T03:00:00Z', 103, {
    deliveries: kinds.map(({ deliveryRecord }) => deliveryRecord),
    inclusions: kinds.map(({ inclusionRecord }) => inclusionRecord),
  }), bundleSha)
  const scopeFields = {
    sourceKind: 'real_scheduled_rollout',
    sourcePolicyVersion: 'v1',
    rosterPolicyVersion: 'v1',
    operatorPolicyVersion: 'v1',
    provider: 'codex',
    model: 'gpt-5.6-terra',
    projectKeys: [...PROJECT_KEYS],
  }
  const shadowScope = candidateDoc('real-rollout-scope', 'shadow', bundleSha, {
    ...scopeFields,
    cohortIds: ['cohort-a', 'cohort-b'],
    scheduledRuns: [scheduledOf(shadowRun)],
    mode: 'observe-only',
    issueKeys: ['BCDA-10700', 'BCED-1'],
  })
  const canaryScope = candidateDoc('real-rollout-scope', 'canary', bundleSha, {
    ...scopeFields,
    cohortIds: options.canaryCohorts ?? ['cohort-a'],
    scheduledRuns: [scheduledOf(canaryRun)],
    mode: 'mutation-and-delivery',
    issueKeys: ['BCDA-10700'],
  })
  const shadowScopeFile = await writeJson(paths.shadow.scope, shadowScope)
  const canaryScopeFile = await writeJson(paths.canary.scope, canaryScope)
  const shadowWindow = await writeJson(paths.shadow.window, candidateDoc('real-rollout-window', 'shadow', bundleSha, {
    scopeSha256: shadowScopeFile.sha256,
    startAt: '2026-08-10T00:00:00Z',
    endAt: options.shadowEndAt ?? '2026-08-10T01:00:00Z',
  }))
  const canaryWindow = await writeJson(paths.canary.window, candidateDoc('real-rollout-window', 'canary', bundleSha, {
    scopeSha256: canaryScopeFile.sha256,
    startAt: options.canaryStartAt ?? '2026-08-10T02:00:00Z',
    endAt: '2026-08-10T03:00:00Z',
  }))
  const receiptFiles = await Promise.all(kinds.map((item, index) => writeJson([
    paths.canary.teamsHourly, paths.canary.teamsDaily, paths.canary.feishuDaily,
  ][index], candidateDoc('real-rollout-delivery-receipt', 'canary', bundleSha, {
    deliveryKind: item.kind,
    deliveryReceipt: true,
    receiptId: item.receiptId,
    deliverySha256: item.deliverySha256,
    payloadSha256: payloadSha,
    inclusionSha256: sha256(canonicalJson(item.inclusionRecord)),
    legacyNotifierOverlapCount: 0,
  }))))
  const inclusion = await writeJson(paths.canary.inclusion, candidateDoc('inclusion-reconciliation', 'canary', bundleSha, {
    deliveryReceiptSha256s: receiptFiles.map((file) => file.sha256),
    inclusionSha256s: kinds.map((item) => sha256(canonicalJson(item.inclusionRecord))),
  }))
  const manifest = await writeJson(paths.jenkinsManifest, {
    schemaVersion: 'customer-defect-triage/jenkins-rollout-manifest/v1',
    candidateCommit: oid,
    candidateTree: tree,
    versionBundleSha256: bundleSha,
    approvedPolicySha256: policy.sha256,
    runs: [shadowRun.manifest, canaryRun.manifest, deliveryRun.manifest],
  })
  await writeJson(paths.jenkinsReceipt, {
    schemaVersion: 'customer-defect-triage/jenkins-rollout-receipt/v1',
    candidateCommit: oid,
    candidateTree: tree,
    versionBundleSha256: bundleSha,
    runManifestSha256: manifest.sha256,
    runs: [shadowRun.receipt, canaryRun.receipt, deliveryRun.receipt],
  })
  return {
    paths, bundleSha, payloadSha, policy, shadowScopeFile, canaryScopeFile, shadowWindow, canaryWindow, inclusion,
    deliveryShas: [
      receiptFiles[0].sha256, receiptFiles[1].sha256, receiptFiles[2].sha256,
      payloadSha, inclusion.sha256,
    ],
  }
}

export const writeApprovalStubs = async (dir) => {
  const support = await writeJson(join(dir, 'support-approval.json'), approvalStub('support-actor-allowlist', 'sourcePolicyVersion'))
  const roster = await writeJson(join(dir, 'roster-approval.json'), approvalStub('final-eligible-roster', 'rosterPolicyVersion'))
  const operator = await writeJson(join(dir, 'operator-approval.json'), approvalStub('operator-directory', 'operatorPolicyVersion'))
  return { support: support.path, roster: roster.path, operator: operator.path }
}
