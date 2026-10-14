import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync,
  writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { pointerFixture, rewriteTerminal } from './fixtures/charterRiskLiveFixture.mjs'

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const json = (path, value) => writeFileSync(path, canonicalLeanJson(value))
const partial = (runDir) => expect(readLiveProgress(runDir).exploration_risk)
  .toMatchObject({ availability: 'partial', total: null, status_counts: null })

describe('live charter risk authority', () => {
  it.each(['outside_policy', 'invalid_bindings', 'lease_mismatch'])(
    'rejects %s committed policy authority', (mode) => {
      const files = pointerFixture()
      const commitPath = join(files.runDir, 'context', 'execution_policy_commit.json')
      const commit = readJson(commitPath)
      if (mode === 'outside_policy') {
        const outside = join(mkdtempSync(join(tmpdir(), 'qbt-risk-policy-')), 'policy.json')
        writeFileSync(outside, readFileSync(join(files.runDir, commit.policy_path)))
        json(commitPath, { ...commit, policy_path: outside })
      } else {
        const bindingsPath = join(files.runDir, commit.bindings_path)
        const bindings = readJson(bindingsPath)
        const changed = mode === 'invalid_bindings'
          ? { ...bindings, plan_digest: 'f'.repeat(64) }
          : { ...bindings, bindings: bindings.bindings.map((row) => ({ ...row,
            requires: row.requires.map((requirement) => ({ ...requirement,
              lease_requirements: { account: 'foreign' } })) })) }
        json(bindingsPath, changed)
        json(commitPath, { ...commit,
          bindings_digest: sha256Bytes(canonicalLeanJson(changed)) })
      }
      partial(files.runDir)
    })

  it('rejects a five-field terminal receipt without publication identity', () => {
    const files = pointerFixture(), id = files.terminal.id
    const receiptPath = join(files.runDir, 'auxiliary', id, 'attempts', '1',
      'terminal_actor_receipt.json')
    const receipt = readJson(receiptPath)
    const shallow = { schema_version: receipt.schema_version, aux_id: id, generation: 1,
      outcome: receipt.outcome, canonical_result_sha256: receipt.canonical_result_sha256 }
    json(receiptPath, shallow)
    const budgetPath = join(files.runDir, 'exploration', 'action-budgets', `${id}-1.json`)
    json(budgetPath, { ...readJson(budgetPath),
      terminal_receipt_sha256: sha256Bytes(canonicalLeanJson(shallow)) })
    partial(files.runDir)
  })

  it('invalidates a later conflicting row for the same charter generation', () => {
    const files = pointerFixture()
    appendFileSync(join(files.runDir, 'exploration', 'risk_journal.jsonl'), canonicalLeanJson({
      ...files.record, disposition: 'passed' }))
    partial(files.runDir)
  })

  it('treats an appended null journal row as partial instead of throwing', () => {
    const files = pointerFixture()
    appendFileSync(join(files.runDir, 'exploration', 'risk_journal.jsonl'), 'null\n')
    expect(() => partial(files.runDir)).not.toThrow()
  })

  it('rejects a terminal receipt whose screenshot publication is absent', () => {
    const files = pointerFixture(), id = files.terminal.id
    const receiptPath = join(files.runDir, 'auxiliary', id, 'attempts', '1',
      'terminal_actor_receipt.json')
    const receipt = { ...readJson(receiptPath), screenshot_basenames: ['missing.png'],
      screenshots: [{ basename: 'missing.png', sha256: 'a'.repeat(64) }] }
    json(receiptPath, receipt)
    const budgetPath = join(files.runDir, 'exploration', 'action-budgets', `${id}-1.json`)
    json(budgetPath, { ...readJson(budgetPath),
      terminal_receipt_sha256: sha256Bytes(canonicalLeanJson(receipt)) })
    partial(files.runDir)
  })

  it('does not report passed without evidence and a positive control', () => {
    const files = pointerFixture()
    rewriteTerminal(files, { ...files.result, outcome: 'passed',
      oracle: files.terminal.charter.oracle, evidence_refs: [], behavioral_candidates: [] },
    { disposition: 'passed' })
    partial(files.runDir)
  })

  it('rejects passed positive-control refs whose evidence files are absent', () => {
    const files = pointerFixture(), evidence = [
      `auxiliary/${files.terminal.id}/attempts/1/evidence/missing.json`]
    rewriteTerminal(files, { ...files.result, outcome: 'passed',
      oracle: files.terminal.charter.oracle, evidence_refs: evidence,
      positive_control: { passed: true, evidence_refs: evidence }, behavioral_candidates: [] },
    { disposition: 'passed' })
    partial(files.runDir)
  })

  it('rejects a screenshot symlink outside the canonical run container', () => {
    const files = pointerFixture(), id = files.terminal.id
    const outside = join(mkdtempSync(join(tmpdir(), 'qbt-risk-shot-')), 'outside.png')
    writeFileSync(outside, 'outside-bytes')
    const screenshot = join(files.runDir, 'auxiliary', id, 'screenshots', 'linked.png')
    mkdirSync(join(screenshot, '..'), { recursive: true }); symlinkSync(outside, screenshot)
    const receiptPath = join(files.runDir, 'auxiliary', id, 'attempts', '1',
      'terminal_actor_receipt.json')
    const receipt = { ...readJson(receiptPath), screenshot_basenames: ['linked.png'],
      screenshots: [{ basename: 'linked.png', sha256: sha256Bytes('outside-bytes') }] }
    json(receiptPath, receipt)
    const budgetPath = join(files.runDir, 'exploration', 'action-budgets', `${id}-1.json`)
    json(budgetPath, { ...readJson(budgetPath),
      terminal_receipt_sha256: sha256Bytes(canonicalLeanJson(receipt)) })
    partial(files.runDir)
  })

  it('rejects unsupported result outcome and journal disposition', () => {
    const files = pointerFixture()
    rewriteTerminal(files, { ...files.result, outcome: 'impossible' },
      { disposition: 'impossible' })
    partial(files.runDir)
  })

  it('rejects a contradictory risk row for an unavailable charter', () => {
    const files = pointerFixture()
    appendFileSync(join(files.runDir, 'exploration', 'risk_journal.jsonl'), canonicalLeanJson({
      ...files.record, charter_id: files.unavailable.id }))
    partial(files.runDir)
  })
})
