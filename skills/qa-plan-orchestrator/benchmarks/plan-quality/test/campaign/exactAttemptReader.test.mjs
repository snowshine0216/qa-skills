import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { appendFile, mkdir, mkdtemp, readFile, realpath, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { deriveExactScenarioEvidence } from '../../lib/campaign/exactScenarioEvidence.mjs'
import { createExactSourceSnapshot } from '../../lib/campaign/exactSourceSnapshot.mjs'
import { jsonArrayObjectCoordinates } from '../../lib/campaign/exactSourceSnapshot.mjs'
import { coordinateInventory, githubLedgerFromCapture, issueExactAttempt, readExactAttempt } from '../../lib/campaign/exactAttemptReader.mjs'

const digest = 'a'.repeat(64)
const coordinate = path => ({ path, digest })
const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }
const repoRoot = fileURLToPath(new URL('../../../../../../', import.meta.url))
const fixtureRoot = fileURLToPath(new URL('../fixtures/campaign', import.meta.url))
const goldenPath = join(fixtureRoot, 'evidence/golden.json')
const attemptPath = root => join(root, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const json = path => readFile(path, 'utf8').then(JSON.parse)
const writeJson = (path, value) => writeFile(path, JSON.stringify(value))
const fixtureCommand = (root, command) => {
  const args = [command, '--campaign', identity.campaign]
  if (command !== 'prepare') args.push('--case', identity.case_id, '--lane', identity.lane, '--trial', '1', '--attempt', '1')
  const result = spawnSync(process.execPath, ['skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs', ...args], { cwd: repoRoot, env: { ...process.env, PLAN_QUALITY_FIXTURES_DIR: fixtureRoot, PLAN_QUALITY_OUTPUT_ROOT: root }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  if (result.status !== 0) throw new Error(`fixture ${command} failed: ${result.stderr}`)
}
// This is deliberately a real Task-4-shaped attempt: it goes through the fixture
// materializer and binding boundary instead of hand-authoring trusted evidence.
const buildExactAttempt = async () => {
  const root = join(await mkdtemp(join(tmpdir(), 'exact-attempt-')), 'output')
  fixtureCommand(root, 'prepare'); fixtureCommand(root, 'run'); fixtureCommand(root, 'resume')
  return { root, config: { exactSources: { [identity.case_id]: { golden_path: goldenPath } } }, bindingPath: join(attemptPath(root), 'qpo-binding.json') }
}
const refreshMaterializationProof = async bindingPath => {
  const binding = await json(bindingPath); const proof = binding.materialization
  proof.receipt.digest = sha(await readFile(proof.receipt.path))
  const manifest = await json(proof.manifest.path); manifest.materialization_receipt_digest = proof.receipt.digest
  await writeJson(proof.manifest.path, manifest); proof.manifest.digest = sha(await readFile(proof.manifest.path))
  await writeJson(bindingPath, binding)
}
const auditFrozenEvidence = ({ approvedDigest, manifestDigest, receiptDigest, binding }) => ({
  manifest_path: binding.materialization.manifest.path, manifest_digest: manifestDigest,
  approved_manifest_path: binding.materialization.approvedManifestPath, approved_manifest_digest: approvedDigest,
  derived_manifest_path: binding.materialization.manifest.path, derived_manifest_digest: manifestDigest,
  materialization_receipt_path: binding.materialization.receipt.path, materialization_receipt_digest: receiptDigest,
  lane: identity.lane, trial: identity.trial,
})
const buildAuditOnlyExactAttempt = async () => {
  const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath); const proof = binding.materialization
  const [lock, approved, derived, receipt] = await Promise.all([json(binding.sources.input_lock.path), json(proof.approvedManifestPath), json(proof.manifest.path), json(proof.receipt.path)])
  const rawRows = ['jira', 'github'].map(family => {
    const file = lock.families[family].files[0]; return { family, file, materialized: receipt.files.find(row => row.original.path === file.path)?.materialized.path }
  })
  for (const { family, file } of rawRows) {
    Object.assign(file, { target_path: `audit/${file.path.split('/').at(-1)}`, generator_visible: false, audit_only: true })
  }
  receipt.files = receipt.files.filter(row => !rawRows.some(({ file }) => row.original.path === file.path))
  await Promise.all(rawRows.map(({ materialized }) => unlink(materialized)))
  const projectionRows = await Promise.all(rawRows.map(async ({ family, file }) => {
    const bytes = await readFile(file.path); const digest = sha(bytes); const sourcePath = `${family}-projection.json`; const path = join(approved.source_root, sourcePath); const materialized = join(derived.source_root, sourcePath)
    const manifestFile = { source_path: sourcePath, target_path: `context/${sourcePath}`, byte_size: bytes.length, sha256: digest, generator_visible: true }
    const lockFile = { path, ...manifestFile }
    await writeFile(path, bytes); await writeFile(materialized, bytes)
    lock.families[family].files.push(lockFile)
    approved.families[family] = { status: 'frozen', files: [manifestFile] }
    derived.families[family] = { status: 'frozen', files: [manifestFile] }
    receipt.files.push({ original: { path, digest }, materialized: { path: materialized, digest } })
    return { family, path, materialized }
  }))
  await writeJson(binding.sources.input_lock.path, lock); const lockDigest = sha(await readFile(binding.sources.input_lock.path))
  await writeJson(proof.approvedManifestPath, approved); const approvedDigest = sha(await readFile(proof.approvedManifestPath))
  receipt.approved_lock.digest = lockDigest; receipt.approved_manifest.digest = approvedDigest; await writeJson(proof.receipt.path, receipt); const receiptDigest = sha(await readFile(proof.receipt.path))
  Object.assign(derived, { approved_manifest_digest: approvedDigest, materialization_receipt_digest: receiptDigest })
  await writeJson(proof.manifest.path, derived); const manifestDigest = sha(await readFile(proof.manifest.path))
  Object.assign(proof, { approved_manifest_digest: approvedDigest, approvedManifestDigest: approvedDigest, manifestDigest, receiptDigest })
  Object.assign(proof.manifest, { digest: manifestDigest }); Object.assign(proof.receipt, { digest: receiptDigest })
  Object.assign(proof.lane, { manifest_digest: manifestDigest, approved_manifest_digest: approvedDigest, materialization_receipt_digest: receiptDigest })
  Object.assign(binding.sources.input_lock, { digest: lockDigest }); Object.assign(binding.sources.manifest, { digest: manifestDigest })
  const frozen_evidence = auditFrozenEvidence({ approvedDigest, manifestDigest, receiptDigest, binding })
  const discoveryPath = join(attemptPath(attempt.root), 'qpo/discovery.json'); const discovery = await json(discoveryPath)
  for (const name of ['task', 'run']) {
    const record = await json(binding.sources[name].path); record.frozen_evidence = frozen_evidence; await writeJson(binding.sources[name].path, record)
    const sourceDigest = sha(await readFile(binding.sources[name].path)); binding.sources[name].digest = sourceDigest; discovery.sources[name].digest = sourceDigest
  }
  for (const name of ['input_lock', 'manifest']) discovery.sources[name].digest = binding.sources[name].digest
  await writeJson(discoveryPath, discovery); await writeJson(attempt.bindingPath, binding)
  return { ...attempt, rawRows, projectionRows }
}
const jiraRows = () => ({
  terminal: true,
  members: [
    { key: 'BCVE-6124', type: 'Feature', created: '2026-07-01T00:00:00Z' },
    { key: 'BCVE-7001', type: 'Story', created: '2026-07-02T00:00:00Z' },
    { key: 'BCVE-9001', type: 'Defect', created: '2026-08-02T00:00:00Z' },
  ],
})
const githubLedger = () => ({ search_ledger: [{ key: 'BCVE-6124', terminal: true, status: 'complete' }, { key: 'BCVE-7001', terminal: true, status: 'complete' }], included_ledger: [{ key: 'BCVE-6124', pr: 6124, fetch_status: 'complete', terminal: true }, { key: 'BCVE-7001', pr: 7001, fetch_status: 'complete', terminal: true }], excluded_ledger: [] })
const input = () => ({
  identity, asOf: '2026-07-31', planCoordinate: coordinate('/trial/plan.md'),
  planBytes: Buffer.from(`# Plan preamble checkout flow\n\n* <P0> Full-width — checkout\n  - Use BCVE-7001 and validate NFKC Ｃｈｅｃｋｏｕｔ flow.\n\n* <P1> Full-width — checkout\n  - Product team Design Test Environment\n\n* <P1> Regression\n  - Investigate BCVE-9001.\n\npost-scenario checkout flow\n`),
  jiraCoordinate: coordinate('/frozen/jira.json'), jiraRows: jiraRows(),
  githubCoordinate: coordinate('/frozen/github.json'), githubLedger: githubLedger(),
  goldenCoordinate: coordinate('/answer/golden.json'),
  goldenRows: [
    { id: 'golden-1', statement: 'checkout flow', priority: 'P0', coordinate: { ...coordinate('/answer/golden.json'), line: 17, ordinal: 2 } },
    { id: 'golden-2', statement: 'Product team', priority: 'P1' },
  ],
})

describe('exact attempt scenario evidence', () => {
  it('projects a terminal frozen Jira capture envelope into the exact inventory schema', () => {
    const value = { provider: { truncated: false, pagination: { complete: true }, issues: [{ key: 'BCVE-6124', fields: { created: '2026-01-01T00:00:00Z', issuetype: { name: 'Feature' } } }], source_partition: { status: 'ok', unresolved_keys: [], rows: [{ key: 'BCVE-6124', created: '2026-01-01T00:00:00Z', type: 'Feature', excluded: false }] } } }
    const result = coordinateInventory({ bytes: Buffer.from(JSON.stringify(value)), coordinate: { path: '/jira_catalog.json', digest } })

    expect(result).toMatchObject({ terminal: true, members: [{ key: 'BCVE-6124', created: '2026-01-01T00:00:00Z', type: 'Feature', coordinate: { path: '/jira_catalog.json', digest, ordinal: 1 } }], rows: [{ key: 'BCVE-6124', excluded: false }] })
  })

  it('projects a complete frozen GitHub capture envelope into one terminal row per eligible key', () => {
    const value = { provider: { eligible_issue_keys: ['BCVE-6124', 'BCVE-6125'], search_ledger: [{ key: 'BCVE-6124', status: 'zero_matches', fetch: { status: 'complete' } }, { key: 'BCVE-6125', status: 'matched', fetch: { status: 'complete' } }] } }

    expect(githubLedgerFromCapture(value)).toEqual({
      search_ledger: [{ key: 'BCVE-6124', status: 'complete', terminal: true }, { key: 'BCVE-6125', status: 'complete', terminal: true }],
      included_ledger: [{ key: 'BCVE-6125', disposition: 'included', fetch_status: 'complete', terminal: true }],
      excluded_ledger: [{ key: 'BCVE-6124', disposition: 'open_non_citable', terminal: true }],
    })
  })

  it('recomputes cutoff eligibility and independently compares the GitHub search ledger', () => {
    const result = deriveExactScenarioEvidence(input())
    expect(result.searchCoverage).toMatchObject({ expected_keys: ['BCVE-6124', 'BCVE-7001'], searched_keys: ['BCVE-6124', 'BCVE-7001'], complete: true })
    expect(result.partition.included).toEqual(['BCVE-6124', 'BCVE-7001'])
    expect(result.answerRows.find(row => row.id === 'golden-1')).toMatchObject({ status: 'covered', generated_coordinate: { line: 3, ordinal: 1 }, answer_coordinate: { line: 17, ordinal: 2 } })
    expect(result.answerRows.find(row => row.id === 'BCVE-9001')).toMatchObject({ kind: 'defect', post_cutoff: true, status: 'covered', generated_coordinate: { line: 9, ordinal: 3 } })
  })

  it('rejects incomplete or disagreeing production-shaped Jira inventories', () => {
    for (const mutate of [
      value => { delete value.members[1].created },
      value => { delete value.members[1].type },
      value => { value.terminal = false },
      value => { value.rows = [{ key: 'BCVE-7001', excluded: true }] },
    ]) {
      const value = jiraRows(); mutate(value)
      expect(() => deriveExactScenarioEvidence({ ...input(), jiraRows: value })).toThrow(/Jira/i)
    }
  })

  it('uses normalized whole tokens inside scenario blocks only and preserves duplicate-title coordinates', () => {
    const result = deriveExactScenarioEvidence(input())
    expect(result.answerRows.find(row => row.id === 'golden-2')?.status).toBe('missing')
    expect(result.generatedRows).toContainEqual(expect.objectContaining({ id: 'generated:0002', kind: 'generated', status: 'missing', unsupported: true, judges: [] }))
    expect(result.generatedRows.find(row => row.id === 'generated:0001')).toMatchObject({ priority: 'P0', support_coordinates: [{ line: 17, ordinal: 2 }], answer_coordinate: { line: 17, ordinal: 2 } })
  })

  it('does not credit scenario titles, headings, preamble, or trailing prose', () => {
    const value = input()
    value.goldenRows = ['Full-width checkout', 'Plan preamble checkout flow', 'post-scenario checkout flow', 'Product team'].map((statement, index) => ({ id: `scope-${index}`, statement, priority: 'P1' }))
    const result = deriveExactScenarioEvidence(value)
    expect(result.answerRows.filter(row => row.kind === 'golden').every(row => row.status === 'missing')).toBe(true)
  })

  it('records every matching scenario and deterministic first support', () => {
    const value = input(); value.goldenRows = [{ id: 'all', statement: 'BCVE-7001', priority: 'P0' }]
    const result = deriveExactScenarioEvidence(value); const answer = result.answerRows[0]
    expect(answer.support_coordinates).toEqual([expect.objectContaining({ ...coordinate('/trial/plan.md'), line: 3, ordinal: 1 })])
    expect(result.generatedRows[0].support_refs).toEqual([{ kind: 'golden', id: 'all', answer_coordinate: coordinate('/answer/golden.json') }])
  })

  it('supports every scenario coordinate that carries the same obligation', () => {
    const value = input(); value.planBytes = Buffer.from('* <P0> One\n  - Validate BCVE-7001.\n* <P1> Two\n  - Validate BCVE-7001.\n'); value.goldenRows = [{ id: 'all', statement: 'BCVE-7001', priority: 'P0' }]
    const result = deriveExactScenarioEvidence(value)
    expect(result.generatedRows.map(row => [row.id, row.status, row.support_refs.map(ref => ref.id)])).toEqual([['generated:0001', 'covered', ['all']], ['generated:0002', 'covered', ['all']]])
  })

  it.each([
    ['duplicate Jira keys', value => { value.members.push({ ...value.members[0] }) }],
    ['unparseable Jira date', value => { value.members[0].created = 'not-a-date' }],
    ['duplicate search key', value => { value.search_ledger.push({ key: 'BCVE-7001' }) }],
    ['nonterminal GitHub search', value => { value.search_ledger[0].terminal = false }],
    ['incomplete GitHub search', value => { delete value.search_ledger[0].status }],
    ['pending GitHub search', value => { value.search_ledger[0].status = 'pending' }],
    ['failed GitHub search', value => { value.search_ledger[0].status = 'failed' }],
    ['missing GitHub disposition', value => { value.included_ledger.pop() }],
    ['extra GitHub disposition', value => { value.included_ledger.push({ key: 'BCVE-9001', terminal: true, fetch_status: 'complete' }) }],
    ['duplicate GitHub disposition', value => { value.included_ledger.push(structuredClone(value.included_ledger[0])) }],
  ])('rejects %s', (_label, mutate) => {
    const value = input(); if (_label.includes('Jira')) { const jira = jiraRows(); mutate(jira); expect(() => deriveExactScenarioEvidence({ ...value, jiraRows: jira })).toThrow(/Jira|cutoff/i) } else { const ledger = githubLedger(); mutate(ledger); expect(() => deriveExactScenarioEvidence({ ...value, githubLedger: ledger })).toThrow(/GitHub/i) }
  })
})

describe('exact source snapshot', () => {
  const id = identity
  const digestOf = bytes => createHash('sha256').update(bytes).digest('hex')
  it('reads each immutable source once and rejects materialized byte drift', async () => {
    const files = new Map(); const put = (path, value) => { const bytes = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)); files.set(path, bytes); return digestOf(bytes) }
    const lockPath = '/out/inputs.lock.json'; const approvedPath = '/out/manifests/approved.json'; const derivedPath = '/out/trial/approved-inputs/manifest.json'; const receiptPath = '/out/trial/approved-inputs/materialization.receipt.json'; const auditPath = '/out/frozen/jira_catalog.json'; const originalPath = '/out/frozen/jira_issue.md'; const materializedPath = '/out/trial/approved-inputs/jira_issue.md'; const originalReceiptPath = '/out/frozen/orchestrator-receipt.json'; const materializedReceiptPath = '/out/trial/approved-inputs/orchestrator-receipt.json'; const knowledgePath = '/out/frozen/knowledge/knowledge.md'; const materializedKnowledgePath = '/out/trial/approved-inputs/knowledge/knowledge.md'
    const auditDigest = put(auditPath, '{"members":["audit only"]}'); const sourceDigest = put(originalPath, '# Jira issue'); put(materializedPath, '# Jira issue'); const protectedReceiptDigest = put(originalReceiptPath, '{"issuer":"parent"}'); put(materializedReceiptPath, '{"issuer":"parent"}'); const knowledgeDigest = put(knowledgePath, 'frozen knowledge'); put(materializedKnowledgePath, 'frozen knowledge')
    const knowledgeRoot = '/out/frozen/knowledge'; const protectedKnowledgeDigest = createHash('sha256').update('knowledge.md').update('\0').update('frozen knowledge').update('\0').digest('hex')
    const lockDigest = put(lockPath, { frozen_root: '/out/frozen', as_of: '2026-07-31', qpo_commit: 'a'.repeat(40), orchestrator_receipt_path: originalReceiptPath, knowledge_root: knowledgeRoot, knowledge_digest: protectedKnowledgeDigest, families: { jira: { status: 'frozen', files: [{ path: auditPath, sha256: auditDigest, target_path: 'audit/jira_catalog.json', generator_visible: false, audit_only: true }, { path: originalPath, sha256: sourceDigest, target_path: 'context/jira_issue.md' }] } } })
    const approved = { feature_id: id.case_id, lane: id.lane, trial: id.trial, as_of: '2026-07-31', qpo_commit: 'a'.repeat(40), source_root: '/out/frozen', families: { jira: { status: 'frozen', files: [{ source_path: 'jira_issue.md', target_path: 'context/jira_issue.md', byte_size: sourceDigest.length, sha256: sourceDigest }] } } }; const approvedDigest = put(approvedPath, approved)
    const receipt = { schema_version: 1, issuer: 'plan-quality-input-materializer', status: 'issued', no_replace: true, identity: id, approved_lock: { path: lockPath, digest: lockDigest }, approved_manifest: { path: approvedPath, digest: approvedDigest }, derived_manifest: { path: derivedPath }, files: [{ original: { path: originalPath, digest: sourceDigest }, materialized: { path: materializedPath, digest: sourceDigest } }, { original: { path: originalReceiptPath, digest: protectedReceiptDigest }, materialized: { path: materializedReceiptPath, digest: protectedReceiptDigest } }, { original: { path: knowledgePath, digest: knowledgeDigest }, materialized: { path: materializedKnowledgePath, digest: knowledgeDigest } }] }; const receiptDigest = put(receiptPath, receipt)
    const derivedDigest = put(derivedPath, { ...approved, manifest_path: derivedPath, source_root: '/out/trial/approved-inputs', orchestrator_receipt_path: materializedReceiptPath, knowledge_root: '/out/trial/approved-inputs/knowledge', approved_manifest_path: approvedPath, approved_manifest_digest: approvedDigest, materialization_receipt: receiptPath, materialization_receipt_digest: receiptDigest })
    const calls = new Map(); const snapshot = createExactSourceSnapshot({ readFile: async path => { calls.set(path, (calls.get(path) ?? 0) + 1); return files.get(path) }, realpath: async path => path })
    const binding = { sources: { receipt: { path: materializedReceiptPath, digest: protectedReceiptDigest, identity: id } }, materialization: { approved_manifest_digest: approvedDigest, manifest: { path: derivedPath, digest: derivedDigest, identity: id }, receipt: { path: receiptPath, digest: receiptDigest, identity: id }, snapshot_root: '/out/trial/approved-inputs' } }
    await expect(snapshot.snapshot({ identity: id, binding, approvedLock: { path: lockPath, digest: lockDigest } })).resolves.toMatchObject({ materialized: expect.any(Map), audit: expect.any(Map) })
    await expect(snapshot.snapshot({ identity: id, binding: { ...binding, sources: { receipt: { ...binding.sources.receipt, path: originalReceiptPath } } }, approvedLock: { path: lockPath, digest: lockDigest } })).rejects.toThrow(/receipt.*mapping|provenance/i)
    expect([...calls.values()].every(count => count === 1)).toBe(true)

    const legacyLock = JSON.parse(files.get(lockPath).toString('utf8'))
    const productionLockDigest = put(lockPath, { schema_version: 2, frozen_root: legacyLock.frozen_root, cases: { [id.case_id]: { lanes: { [id.lane]: legacyLock } } } })
    const productionReceipt = JSON.parse(files.get(receiptPath).toString('utf8'))
    productionReceipt.approved_lock.digest = productionLockDigest
    const productionReceiptDigest = put(receiptPath, productionReceipt)
    const productionDerived = JSON.parse(files.get(derivedPath).toString('utf8'))
    productionDerived.materialization_receipt_digest = productionReceiptDigest
    const productionDerivedDigest = put(derivedPath, productionDerived)
    const productionBinding = structuredClone(binding)
    productionBinding.materialization.manifest.digest = productionDerivedDigest
    productionBinding.materialization.receipt.digest = productionReceiptDigest
    const productionSnapshot = createExactSourceSnapshot({ readFile: async path => files.get(path), realpath: async path => path })

    await expect(productionSnapshot.snapshot({ identity: id, binding: productionBinding, approvedLock: { path: lockPath, digest: productionLockDigest } })).rejects.toThrow(/approved manifest schema version/i)
  })

  it('scans JSON object coordinates without confusing escaped braces in strings', () => {
    const bytes = Buffer.from('{\n  "obligations": [\n    {"text":"escaped \\"}\\""},\n    {"nested":{"ok":true}}\n  ]\n}')
    expect(jsonArrayObjectCoordinates({ bytes, arrayKey: 'obligations', path: '/golden.json', digest }).map(row => [row.line, row.ordinal])).toEqual([[3, 1], [4, 2]])
  })
})

describe('Current QPO binding fail-closed', () => {
  it('fail-closes when qpo-binding.json is missing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'exact-missing-qpo-binding-'))
    await expect(readExactAttempt({
      outputRoot: root,
      repoRoot,
      config: { exactSources: { [identity.case_id]: { golden_path: goldenPath } } },
      identity,
    })).rejects.toThrow(/ENOENT|no such file|qpo-binding|EXACT_ATTEMPT/i)
  })
})

describe('real materialized exact attempts', () => {
  it('publishes a forward-only recovery receipt when an unbound invalid exact receipt already exists', async () => {
    const attempt = await buildExactAttempt(); const path = join(attempt.root, 'evaluations/BCVE-6124/unified/trial-1/attempt-1/exact.json'); await mkdir(join(path, '..'), { recursive: true })
    const invalid = Buffer.from(JSON.stringify({ status: 'invalid', identity, checks: [], rows: [] })); await writeFile(path, invalid); await writeFile(`${path}.sha256`, `${sha(invalid)}\n`)

    const recovered = await issueExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity, opened: {} })
    expect(recovered).toMatchObject({ status: 'valid', issued_receipt: { issued: true } })
    expect(recovered.issued_receipt.path).toMatch(/exact\.recovery-1\.json$/)
    await expect(json(path)).resolves.toMatchObject({ status: 'invalid' })
    await expect(issueExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity, opened: { exact_digest: recovered.issued_receipt.digest } })).resolves.toMatchObject({ status: 'valid', issued_receipt: { digest: recovered.issued_receipt.digest } })
  }, 65_000)

  it('accepts legacy task/run identity projected by their bound coordinates', async () => {
    const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath)
    const discoveryPath = join(attemptPath(attempt.root), 'qpo/discovery.json'); const discovery = await json(discoveryPath)
    for (const name of ['task', 'run']) {
      const record = await json(binding.sources[name].path)
      delete record.identity; record.run_key = 'legacy-run-key'; record.frozen_evidence.runtime_digest = 'f'.repeat(64)
      if (name === 'task') record.feature_id = identity.case_id
      await writeJson(binding.sources[name].path, record)
      binding.sources[name].digest = sha(await readFile(binding.sources[name].path)); discovery.sources[name].digest = binding.sources[name].digest
    }
    await writeJson(attempt.bindingPath, binding); await writeJson(discoveryPath, discovery)

    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).resolves.toMatchObject({ status: 'valid' })
  }, 65_000)

  it('reads an immutable bound prefix when resume appends a replay-identical trace row', async () => {
    const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath); const tracePath = binding.sources.trace.path
    const replay = { schema_version: 1, kind: 'invocation', ts: '2026-08-12T00:00:00.000Z', run_id: 'qpo', stage: 'phase0', attempt: 1, entry: 'frozenEvidence/phaseAdapters.mjs', params: { frozen_evidence: { manifest_digest: 'a'.repeat(64) } }, prompt_paths: [], manifest_path: null }
    await writeFile(tracePath, `${JSON.stringify(replay)}\n`)
    binding.sources.trace.digest = sha(await readFile(tracePath)); await writeJson(attempt.bindingPath, binding)
    const discoveryPath = join(attemptPath(attempt.root), 'qpo/discovery.json'); const discovery = await json(discoveryPath)
    discovery.sources.trace.digest = binding.sources.trace.digest; await writeJson(discoveryPath, discovery)
    await appendFile(tracePath, `${JSON.stringify({ ...replay, ts: '2026-08-12T23:59:59.000Z' })}\n`)

    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).resolves.toMatchObject({ status: 'valid' })
  }, 65_000)

  it('reads every Task-4-bound proof exactly once and derives from the materialized Jira and GitHub bytes', async () => {
    const attempt = await buildExactAttempt(); const calls = new Map()
    const fs = { readFile: async path => { calls.set(path, (calls.get(path) ?? 0) + 1); return readFile(path) }, realpath }
    const exact = await readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity, fs })
    expect(exact).toMatchObject({ status: 'valid' })
    expect(exact.rows.filter(row => ['golden', 'defect'].includes(row.kind)).map(row => [row.kind, row.answer_coordinate.line, row.answer_coordinate.ordinal])).toEqual(expect.arrayContaining([['golden', expect.any(Number), expect.any(Number)], ['defect', expect.any(Number), expect.any(Number)]]))
    const binding = await json(attempt.bindingPath); const proof = binding.materialization
    const expected = [attempt.bindingPath, join(attemptPath(attempt.root), 'qpo/discovery.json'), ...Object.values(binding.sources).map(row => row.path), ...Object.values(binding.archives).map(row => row.destination), proof.manifest.path, proof.receipt.path, goldenPath]
    const receipt = await json(proof.receipt.path)
    expected.push(receipt.approved_lock.path, receipt.approved_manifest.path, ...receipt.files.flatMap(row => [row.original.path, row.materialized.path]))
    expect(expected.filter(path => calls.get(path) !== 1)).toEqual([])
    expect([...calls.values()].every(count => count === 1)).toBe(true)
    const digestCheck = exact.evidence_coordinates.find(row => row.name === 'input_digests')
    expect(digestCheck.coordinates.every(row => row.path.includes('/approved-inputs/'))).toBe(true)
    expect(digestCheck.coordinates.some(row => row.path.includes('/frozen/'))).toBe(false)
  }, 65_000)

  it('reads audit-only Jira and GitHub directly from frozen inputs while retaining normal materialized evidence', async () => {
    const attempt = await buildAuditOnlyExactAttempt(); const exact = await readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })
    expect(exact.status).toBe('valid')
    const binding = await json(attempt.bindingPath); const [approved, derived, receipt] = await Promise.all([json(binding.materialization.approvedManifestPath), json(binding.materialization.manifest.path), json(binding.materialization.receipt.path)])
    const rawPaths = attempt.rawRows.map(({ file }) => file.path)
    const inputDigests = exact.evidence_coordinates.find(row => row.name === 'input_digests').coordinates
    expect(attempt.rawRows.every(({ file }) => file.audit_only === true && file.generator_visible === false && file.target_path.startsWith('audit/'))).toBe(true)
    expect(inputDigests.filter(row => rawPaths.includes(row.path))).toHaveLength(rawPaths.length)
    expect(attempt.projectionRows.every(row => inputDigests.some(coordinate => coordinate.path === row.materialized))).toBe(true)
    expect(attempt.projectionRows.every(row => JSON.stringify(approved.families[row.family]).includes(`${row.family}-projection.json`) && JSON.stringify(derived.families[row.family]).includes(`${row.family}-projection.json`))).toBe(true)
    expect(attempt.projectionRows.every(row => receipt.files.some(file => file.original.path === row.path && file.materialized.path === row.materialized))).toBe(true)
    for (const manifest of [approved, derived]) expect(JSON.stringify(manifest.families)).not.toMatch(/jira_catalog|github_eligible/)
    expect(receipt.files.some(row => rawPaths.includes(row.original.path))).toBe(false)
    await Promise.all(attempt.rawRows.map(({ materialized }) => expect(readFile(materialized)).rejects.toMatchObject({ code: 'ENOENT' })))
    await Promise.all(attempt.projectionRows.map(({ materialized }) => expect(readFile(materialized)).resolves.toBeInstanceOf(Buffer)))
    await writeFile(rawPaths[0], 'audit drift')
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/audit-only input bytes drifted/i)
  }, 65_000)

  it('rejects audit-only raw-input aliases before evaluation', async () => {
    const attempt = await buildAuditOnlyExactAttempt(); const raw = attempt.rawRows[0]; const alias = join(attempt.root, 'audit-alias.json')
    await writeFile(alias, await readFile(raw.file.path)); await unlink(raw.file.path); await symlink(alias, raw.file.path)
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/audit-only input.*alias|audit-only input.*snapshot root/i)
  }, 65_000)

  it.each(['task', 'run'])('rejects %s frozen-evidence digest drift even when its bound source digest is refreshed', async sourceName => {
    const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath)
    const record = await json(binding.sources[sourceName].path)
    record.frozen_evidence.manifest_digest = 'f'.repeat(64)
    await writeJson(binding.sources[sourceName].path, record)
    const changedDigest = sha(await readFile(binding.sources[sourceName].path))
    binding.sources[sourceName].digest = changedDigest
    const discoveryPath = join(attemptPath(attempt.root), 'qpo/discovery.json')
    const discovery = await json(discoveryPath); discovery.sources[sourceName].digest = changedDigest
    await writeJson(discoveryPath, discovery); await writeJson(attempt.bindingPath, binding)
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/frozen evidence|manifest/i)
  }, 65_000)

  it('rejects binding and discovery manifests coherently swapped to the spawn manifest', async () => {
    const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath)
    const discoveryPath = join(attemptPath(attempt.root), 'qpo/discovery.json'); const discovery = await json(discoveryPath)
    const spawnPath = join(attemptPath(attempt.root), 'qpo/spawn.json'); const spawnDigest = sha(await readFile(spawnPath))
    const swapped = { path: spawnPath, digest: spawnDigest, identity }
    binding.sources.manifest = swapped; discovery.sources.manifest = swapped
    await writeJson(discoveryPath, discovery); await writeJson(attempt.bindingPath, binding)
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/manifest|materialization/i)
  }, 65_000)

  it('rejects a coherent approved/derived/receipt family omission while the approved lock remains unchanged', async () => {
    const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath); const proof = binding.materialization
    const approved = await json(proof.approvedManifestPath); const derived = await json(proof.manifest.path); const receipt = await json(proof.receipt.path)
    const omitted = approved.families.xf_knowledge.files[0]
    delete approved.families.xf_knowledge; delete derived.families.xf_knowledge
    receipt.files = receipt.files.filter(row => row.original.path !== omitted.path)
    await writeJson(proof.approvedManifestPath, approved); const approvedDigest = sha(await readFile(proof.approvedManifestPath))
    derived.approved_manifest_digest = approvedDigest; await writeJson(proof.manifest.path, derived); const derivedDigest = sha(await readFile(proof.manifest.path))
    receipt.approved_manifest.digest = approvedDigest; receipt.derived_manifest.digest = derivedDigest; await writeJson(proof.receipt.path, receipt); const receiptDigest = sha(await readFile(proof.receipt.path))
    Object.assign(proof, { approved_manifest_digest: approvedDigest, manifestDigest: derivedDigest, receiptDigest })
    Object.assign(proof.manifest, { digest: derivedDigest }); Object.assign(proof.receipt, { digest: receiptDigest })
    binding.sources.manifest.digest = derivedDigest
    const discoveryPath = join(attemptPath(attempt.root), 'qpo/discovery.json'); const discovery = await json(discoveryPath)
    discovery.sources.manifest.digest = derivedDigest
    for (const name of ['task', 'run']) {
      const record = await json(binding.sources[name].path)
      Object.assign(record.frozen_evidence, { manifest_digest: derivedDigest, approved_manifest_digest: approvedDigest, derived_manifest_digest: derivedDigest, materialization_receipt_digest: receiptDigest })
      await writeJson(binding.sources[name].path, record); const sourceDigest = sha(await readFile(binding.sources[name].path))
      binding.sources[name].digest = sourceDigest; discovery.sources[name].digest = sourceDigest
    }
    await writeJson(discoveryPath, discovery); await writeJson(attempt.bindingPath, binding)
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/ledger|manifest|materialization/i)
  }, 65_000)

  it.each([
    ['omitted mapping', async ({ receipt }) => { receipt.files.pop() }],
    ['extra mapping', async ({ receipt }) => { receipt.files.push(structuredClone(receipt.files[0])) }],
    ['swapped original/materialized pair', async ({ receipt }) => { [receipt.files[0].materialized, receipt.files[1].materialized] = [receipt.files[1].materialized, receipt.files[0].materialized] }],
    ['duplicate mapping', async ({ receipt }) => { receipt.files[1].original = structuredClone(receipt.files[0].original) }],
    ['materialization receipt schema drift', async ({ receipt }) => { receipt.schema_version = 2 }],
    ['materialization receipt issuer drift', async ({ receipt }) => { receipt.issuer = 'untrusted' }],
    ['materialization receipt identity drift', async ({ receipt }) => { receipt.identity = { ...identity, attempt: 2 } }],
    ['derived-only metadata mismatch', async ({ derived }) => { derived.approved_manifest_digest = 'f'.repeat(64) }],
  ])('fails closed for %s', async (_label, mutate) => {
    const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath); const receipt = await json(binding.materialization.receipt.path); const derived = await json(binding.materialization.manifest.path)
    await mutate({ receipt, derived }); await writeJson(binding.materialization.receipt.path, receipt); await writeJson(binding.materialization.manifest.path, derived); await refreshMaterializationProof(attempt.bindingPath)
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/EXACT_ATTEMPT/)
  }, 65_000)

  it.each([
    ['approved manifest drift', async attempt => { const binding = await json(attempt.bindingPath); await writeFile(join(attempt.root, 'frozen/approved-inputs-manifest.json'), '{"drift":true}') }],
    ['derived manifest drift', async attempt => { const binding = await json(attempt.bindingPath); await writeFile(binding.materialization.manifest.path, '{"drift":true}') }],
    ['original source drift', async attempt => { const binding = await json(attempt.bindingPath); const receipt = await json(binding.materialization.receipt.path); await writeFile(receipt.files[0].original.path, 'drift') }],
    ['materialized source drift', async attempt => { const binding = await json(attempt.bindingPath); const receipt = await json(binding.materialization.receipt.path); await writeFile(receipt.files[0].materialized.path, 'drift') }],
  ])('fails closed for %s', async (_label, mutate) => {
    const attempt = await buildExactAttempt(); await mutate(attempt)
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/EXACT_ATTEMPT/)
  }, 65_000)

  it('revalidates sources before reusing an exact receipt', async () => {
    const attempt = await buildExactAttempt()
    const issued = await issueExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })
    expect(issued.status).toBe('valid')
    const binding = await json(attempt.bindingPath); const receipt = await json(binding.materialization.receipt.path)
    await writeFile(receipt.files[0].original.path, 'drift after issue')
    await expect(issueExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity, opened: { exact_digest: issued.issued_receipt.digest } })).rejects.toThrow(/EXACT_ATTEMPT/)
  }, 65_000)

  it('rejects a materialized snapshot symlink that escapes the attempt root', async () => {
    const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath); const receipt = await json(binding.materialization.receipt.path); const target = receipt.files[0].materialized.path
    const outside = join(attempt.root, 'outside.json'); await writeFile(outside, await readFile(target)); await unlink(target); await symlink(outside, target)
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/escapes snapshot root/i)
  }, 65_000)

  it('rejects original aliases and canonical duplicate materialized targets', async () => {
    const attempt = await buildExactAttempt(); const binding = await json(attempt.bindingPath); const receipt = await json(binding.materialization.receipt.path)
    const first = receipt.files[0]; const alias = `${first.original.path}.alias`; await symlink(first.original.path, alias)
    first.original.path = alias; await writeJson(binding.materialization.receipt.path, receipt); await refreshMaterializationProof(attempt.bindingPath)
    await expect(readExactAttempt({ outputRoot: attempt.root, repoRoot, config: attempt.config, identity })).rejects.toThrow(/materialization|alias|snapshot root/i)
  }, 65_000)
})
