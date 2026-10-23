import { beforeEach, afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { seedQaRun } from '../inputs/fixtures/qaRun.mjs'
import { createGitOrigin, git } from './fixtures/gitOrigin.mjs'
import { seedSqlView } from './fixtures/seedSqlView.mjs'
import { envFor, passingPolicy, seedAuthorApproval } from './fixtures/authorHarness.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { contractPath, e2eSuggestionsExtractPath } from '../../lib/contract/paths.mjs'
import { authorReceiptPath } from '../../lib/author/artifactPaths.mjs'
import { confirmAuthor } from '../../lib/author/confirmAuthor.mjs'

let fixture, root, source, contract, task
beforeEach(async () => {
  fixture = createGitOrigin()
  seedSqlView(fixture.originRoot)
  root = mkdtempSync(join(tmpdir(), 'qa-author-complete-'))
  source = seedQaRun(root)
  contract = structuredClone(loadContractFixture('tc-shape'))
  const old = contract.selected_cases[0].id
  for (const path of [contract.config_path, ...contract.spec_paths]) {
    const file = join(fixture.originRoot, path)
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll(old, 'TC-01'))
  }
  git(fixture.originRoot, 'add', '-A')
  git(fixture.originRoot, 'commit', '-qm', 'source-case fixture')
  git(fixture.originRoot, 'update-ref', 'refs/remotes/origin/m2021', git(fixture.originRoot, 'rev-parse', 'HEAD'))
  contract.selected_cases[0].id = 'TC-01'
  contract.local_command.case_ids = ['TC-01']
  await writeJsonAtomic(contractPath(root), contract)
  await writeJsonAtomic(e2eSuggestionsExtractPath(root), {
    selected_cases: [{ source_case: { id: 'TC-01' } }], skips: [],
  })
  const approval = await seedAuthorApproval({ fixture, runDir: root, contract, withReceipt: true })
  task = { feature: source.feature, qa_run: source.qaRun, ...approval }
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
  rmSync(fixture.sandbox, { recursive: true, force: true })
})
const confirm = (options = {}) => confirmAuthor({ runDir: root, env: envFor(fixture), task,
  policyFn: passingPolicy, ...options })

it('writes a spec only after the real author confirmation succeeds', async () => {
  await writeJsonAtomic(authorReceiptPath(root), { ok: true })
  const result = await confirm()
  expect(result.evaluation.ok).toBe(true)
  expect(readFileSync(source.resultsPath, 'utf8')).toBe(source.results.replace('| yes | |',
    `| yes | ${contract.selected_cases[0].spec_path} |`))
  expect(readFileSync(source.planPath, 'utf8')).toBe(source.plan)
})

it('leaves Spec empty for missing author receipt and for failed checks', async () => {
  expect((await confirm()).evaluation.ok).toBe(false)
  expect(readFileSync(source.resultsPath, 'utf8')).toBe(source.results)
  await writeJsonAtomic(authorReceiptPath(root), { ok: true })
  expect((await confirm({ checksOk: false })).evaluation.ok).toBe(false)
  expect(readFileSync(source.resultsPath, 'utf8')).toBe(source.results)
})

it('fails completion on revoked approval without altering human edits', async () => {
  await writeJsonAtomic(authorReceiptPath(root), { ok: true })
  const current = source.results.replace('| yes | |', '| [ ] | |')
  writeFileSync(source.resultsPath, current)
  const result = await confirm()
  expect(result.evaluation.ok).toBe(false)
  expect(result.evaluation.errors.join(' ')).toMatch(/approv/)
  expect(readFileSync(source.resultsPath, 'utf8')).toBe(current)
})
