import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, realpath, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { deriveExactScenarioEvidence } from '../../lib/campaign/exactScenarioEvidence.mjs'
import { createExactSourceSnapshot } from '../../lib/campaign/exactSourceSnapshot.mjs'
import { jsonArrayObjectCoordinates } from '../../lib/campaign/exactSourceSnapshot.mjs'
import { issueExactAttempt, readExactAttempt } from '../../lib/campaign/exactAttemptReader.mjs'

const digest = 'a'.repeat(64)
const coordinate = path => ({ path, digest })
const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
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
    const lockPath = '/out/inputs.lock.json'; const approvedPath = '/out/manifests/approved.json'; const derivedPath = '/out/trial/approved-inputs/manifest.json'; const receiptPath = '/out/trial/approved-inputs/materialization.receipt.json'; const originalPath = '/out/frozen/jira.json'; const materializedPath = '/out/trial/approved-inputs/jira.json'; const originalReceiptPath = '/out/frozen/orchestrator-receipt.json'; const materializedReceiptPath = '/out/trial/approved-inputs/orchestrator-receipt.json'; const knowledgePath = '/out/frozen/knowledge/knowledge.md'; const materializedKnowledgePath = '/out/trial/approved-inputs/knowledge/knowledge.md'
    const sourceDigest = put(originalPath, '{"members":[]}'); put(materializedPath, '{"members":[]}'); const protectedReceiptDigest = put(originalReceiptPath, '{"issuer":"parent"}'); put(materializedReceiptPath, '{"issuer":"parent"}'); const knowledgeDigest = put(knowledgePath, 'frozen knowledge'); put(materializedKnowledgePath, 'frozen knowledge')
    const knowledgeRoot = '/out/frozen/knowledge'; const protectedKnowledgeDigest = createHash('sha256').update('knowledge.md').update('\0').update('frozen knowledge').update('\0').digest('hex')
    const lockDigest = put(lockPath, { as_of: '2026-07-31', qpo_commit: 'a'.repeat(40), orchestrator_receipt_path: originalReceiptPath, knowledge_root: knowledgeRoot, knowledge_digest: protectedKnowledgeDigest, families: { jira: { status: 'frozen', files: [{ path: originalPath, sha256: sourceDigest }] } } })
    const approved = { feature_id: id.case_id, lane: id.lane, trial: id.trial, as_of: '2026-07-31', qpo_commit: 'a'.repeat(40), source_root: '/out/frozen', families: { jira: { status: 'frozen', files: [{ source_path: 'jira.json', sha256: sourceDigest }] } } }; const approvedDigest = put(approvedPath, approved)
    const receipt = { schema_version: 1, issuer: 'plan-quality-input-materializer', status: 'issued', no_replace: true, identity: id, approved_lock: { path: lockPath, digest: lockDigest }, approved_manifest: { path: approvedPath, digest: approvedDigest }, derived_manifest: { path: derivedPath }, files: [{ original: { path: originalPath, digest: sourceDigest }, materialized: { path: materializedPath, digest: sourceDigest } }, { original: { path: originalReceiptPath, digest: protectedReceiptDigest }, materialized: { path: materializedReceiptPath, digest: protectedReceiptDigest } }, { original: { path: knowledgePath, digest: knowledgeDigest }, materialized: { path: materializedKnowledgePath, digest: knowledgeDigest } }] }; const receiptDigest = put(receiptPath, receipt)
    const derivedDigest = put(derivedPath, { ...approved, manifest_path: derivedPath, source_root: '/out/trial/approved-inputs', orchestrator_receipt_path: materializedReceiptPath, knowledge_root: '/out/trial/approved-inputs/knowledge', approved_manifest_path: approvedPath, approved_manifest_digest: approvedDigest, materialization_receipt: receiptPath, materialization_receipt_digest: receiptDigest })
    const calls = new Map(); const snapshot = createExactSourceSnapshot({ readFile: async path => { calls.set(path, (calls.get(path) ?? 0) + 1); return files.get(path) }, realpath: async path => path })
    await expect(snapshot.snapshot({ identity: id, binding: { materialization: { approved_manifest_digest: approvedDigest, manifest: { path: derivedPath, digest: derivedDigest, identity: id }, receipt: { path: receiptPath, digest: receiptDigest, identity: id }, snapshot_root: '/out/trial/approved-inputs' } }, approvedLock: { path: lockPath, digest: lockDigest } })).resolves.toMatchObject({ materialized: expect.any(Map) })
    expect([...calls.values()].every(count => count === 1)).toBe(true)
  })

  it('scans JSON object coordinates without confusing escaped braces in strings', () => {
    const bytes = Buffer.from('{\n  "obligations": [\n    {"text":"escaped \\"}\\""},\n    {"nested":{"ok":true}}\n  ]\n}')
    expect(jsonArrayObjectCoordinates({ bytes, arrayKey: 'obligations', path: '/golden.json', digest }).map(row => [row.line, row.ordinal])).toEqual([[3, 1], [4, 2]])
  })
})

describe('real materialized exact attempts', () => {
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
