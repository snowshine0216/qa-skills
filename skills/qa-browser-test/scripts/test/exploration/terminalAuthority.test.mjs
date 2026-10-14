import { appendFile, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'
import { readActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { prepareTerminalCommitFixture } from './fixtures/charterTerminalLifecycleFixture.mjs'

async function crashAfterTerminal(prepared) {
  const { files, resultFile, publishDisposition } = prepared
  await expect(commitAuxiliaryResult({ runDir: files.runDir, auxId: files.published.aux_id,
    generation: 1, resultFile, publishDisposition,
    _afterTerminalReceipt: () => { throw Object.assign(new Error('crash'),
      { code: 'TEST_AFTER_TERMINAL' }) } })).rejects.toMatchObject({ code: 'TEST_AFTER_TERMINAL' })
}

describe('exploration terminal authority', () => {
  it('rejects a forged precreated terminal receipt without publication authority', async () => {
    const prepared = await prepareTerminalCommitFixture()
    const { files, resultFile } = prepared
    const result = JSON.parse(await readFile(resultFile, 'utf8'))
    const receiptPath = join(files.runDir, 'auxiliary', files.published.aux_id,
      'attempts', '1', 'terminal_actor_receipt.json')
    await writeFile(receiptPath, canonicalLeanJson({
      schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: result.aux_id,
      generation: 1, outcome: result.outcome, finished_at: result.finished_at,
      canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)),
    }))

    await expect(commitAuxiliaryResult({ runDir: files.runDir, auxId: result.aux_id,
      generation: 1, resultFile })).rejects.toMatchObject({
        code: 'AUXILIARY_TERMINAL_RECEIPT_MISMATCH',
      })
  })

  it('rejects a permit row whose one-use argv route receipt is absent', async () => {
    const prepared = await prepareTerminalCommitFixture()
    const { files, result, resultFile, publishDisposition } = prepared
    await unlink(join(files.runDir, result.action_receipt_refs[0]))

    await expect(commitAuxiliaryResult({ runDir: files.runDir, auxId: result.aux_id,
      generation: 1, resultFile, publishDisposition })).rejects.toMatchObject({
      code: 'EXPLORATION_RESULT_AUTHORITY_INVALID',
    })
  })

  it('rejects a v2 success route whose exit tuple differs from its permit', async () => {
    const prepared = await prepareTerminalCommitFixture()
    const { files, result, resultFile, publishDisposition } = prepared
    const budgetPath = join(files.runDir, 'exploration', 'action-budgets',
      `${result.aux_id}-1.json`)
    const budget = JSON.parse(await readFile(budgetPath, 'utf8'))
    const routePath = join(files.runDir, result.action_receipt_refs[0])
    const route = JSON.parse(await readFile(routePath, 'utf8'))
    const claim = JSON.parse(await readFile(routePath.replace(/\.route-receipt\.json$/, '.route-claim.json'),
      'utf8'))
    const body = { ...budget.permits[0], route_claim_digest: sha256Bytes(canonicalLeanJson(claim)),
      checkpoint_sequence: 1, checkpoint_digest: 'a'.repeat(64), receipt_event_cursor: 1,
      response_id: 'decision-1', response_sequence: 1, response_decision: 'continue',
      response_evidence_cursor: 1, ack_digest: 'b'.repeat(64), authority_digest: 'c'.repeat(64),
      invocation_outcome: 'succeeded', termination_request_state: 'not_required',
      exit_status: 0, signal: null, error_code: null, termination_request_digest: null }
    const permit = { ...body,
      permit_outcome_digest: sha256Bytes(canonicalLeanJson(body)) }
    await writeFile(budgetPath, canonicalLeanJson({ ...budget, permits: [permit] }))
    await writeFile(routePath, canonicalLeanJson({ ...route,
      schema_version: 'qbt-exploration-action-route-receipt/v2',
      route_claim_digest: permit.route_claim_digest,
      checkpoint_sequence: 1, authority_digest: permit.authority_digest,
      permit_outcome_digest: permit.permit_outcome_digest, outcome: 'succeeded',
      exit_status: null, signal: null, error_code: null,
      termination_request_state: 'not_required', termination_request_digest: null }))

    await expect(commitAuxiliaryResult({ runDir: files.runDir, auxId: result.aux_id,
      generation: 1, resultFile, publishDisposition })).rejects.toMatchObject({
        code: 'EXPLORATION_RESULT_AUTHORITY_INVALID',
      })
  })

  it('rejects a legacy completed route for a modern failed permit', async () => {
    const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
    const { files, result, resultFile, publishDisposition } = prepared
    const budgetPath = join(files.runDir, 'exploration', 'action-budgets',
      `${result.aux_id}-1.json`)
    const budget = JSON.parse(await readFile(budgetPath, 'utf8'))
    const routePath = join(files.runDir, result.action_receipt_refs[0])
    const claim = JSON.parse(await readFile(
      routePath.replace(/\.route-receipt\.json$/, '.route-claim.json'), 'utf8'))
    const body = { ...budget.permits[0], route_claim_digest: sha256Bytes(canonicalLeanJson(claim)),
      checkpoint_sequence: 1, checkpoint_digest: 'a'.repeat(64), receipt_event_cursor: 1,
      response_id: 'decision-1', response_sequence: 1, response_decision: 'continue',
      response_evidence_cursor: 1, ack_digest: 'b'.repeat(64), authority_digest: 'c'.repeat(64),
      invocation_outcome: 'nonzero_exit', termination_request_state: 'not_required',
      exit_status: 7, signal: null, error_code: null, termination_request_digest: null }
    const permit = { ...body, permit_outcome_digest: sha256Bytes(canonicalLeanJson(body)) }
    await writeFile(budgetPath, canonicalLeanJson({ ...budget, permits: [permit] }))
    await writeFile(resultFile, canonicalLeanJson({ ...result, outcome: 'blocked' }))

    await expect(commitAuxiliaryResult({ runDir: files.runDir, auxId: result.aux_id,
      generation: 1, resultFile, publishDisposition })).rejects.toMatchObject({
        code: 'EXPLORATION_RESULT_AUTHORITY_INVALID',
      })
  })

  it.each([
    ['blocked', { exit_status: null, signal: 'SIGKILL', error_code: null }, 'nonzero_exit'],
    ['inconclusive', { exit_status: null, signal: null,
      error_code: 'ERR_SPAWN_FAILED' }, 'spawn_failed'],
  ])('settles %s after a truthful process failure tuple', async (terminalOutcome, tuple, routeOutcome) => {
    const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
    const { files, result, resultFile, publishDisposition } = prepared
    const budgetPath = join(files.runDir, 'exploration', 'action-budgets', `${result.aux_id}-1.json`)
    const budget = JSON.parse(await readFile(budgetPath, 'utf8'))
    const routePath = join(files.runDir, result.action_receipt_refs[0])
    const route = JSON.parse(await readFile(routePath, 'utf8'))
    const claim = JSON.parse(await readFile(
      routePath.replace(/\.route-receipt\.json$/, '.route-claim.json'), 'utf8'))
    const body = { ...budget.permits[0], route_claim_digest: sha256Bytes(canonicalLeanJson(claim)),
      checkpoint_sequence: 1, checkpoint_digest: 'a'.repeat(64), receipt_event_cursor: 1,
      response_id: 'decision-1', response_sequence: 1, response_decision: 'continue',
      response_evidence_cursor: 1, ack_digest: 'b'.repeat(64), authority_digest: 'c'.repeat(64),
      invocation_outcome: routeOutcome, termination_request_state: 'not_required', ...tuple,
      termination_request_digest: null }
    const permit = { ...body, permit_outcome_digest: sha256Bytes(canonicalLeanJson(body)) }
    await writeFile(budgetPath, canonicalLeanJson({ ...budget, permits: [permit] }))
    await writeFile(routePath, canonicalLeanJson({ ...route,
      schema_version: 'qbt-exploration-action-route-receipt/v2',
      route_claim_digest: permit.route_claim_digest, checkpoint_sequence: 1,
      authority_digest: permit.authority_digest, permit_outcome_digest: permit.permit_outcome_digest,
      outcome: routeOutcome, ...tuple, termination_request_state: 'not_required',
      termination_request_digest: null }))
    await writeFile(resultFile, canonicalLeanJson({ ...result, outcome: terminalOutcome }))

    await expect(commitAuxiliaryResult({ runDir: files.runDir, auxId: result.aux_id,
      generation: 1, resultFile, publishDisposition })).resolves.toMatchObject({ status: 'committed' })
    await expect(readActionBudget(files.runDir, result.aux_id, 1))
      .resolves.toMatchObject({ status: 'settled' })
  })

  it('does not settle a recovered terminal receipt after its exploration pointer is deleted', async () => {
    const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
    const { files, resultFile, publishDisposition } = prepared
    await crashAfterTerminal(prepared)
    await unlink(join(files.runDir, 'exploration', 'commits', `${files.published.aux_id}.json`))

    await expect(commitAuxiliaryResult({ runDir: files.runDir,
      auxId: files.published.aux_id, generation: 1, resultFile,
      publishDisposition })).rejects.toMatchObject({ code: 'AUXILIARY_IDENTITY_UNKNOWN' })
    await expect(readActionBudget(files.runDir, files.published.aux_id, 1))
      .resolves.toMatchObject({ status: 'reserved' })
  })

  it.each(['duplicate_object_end', 'conflicting_usage'])(
    'rejects recovered terminal authority with %s', async (mode) => {
      const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
      const { files, result, resultFile, publishDisposition } = prepared
      await crashAfterTerminal(prepared)
      if (mode === 'duplicate_object_end') {
        const eventsPath = join(files.runDir, 'events.jsonl')
        const event = (await readFile(eventsPath, 'utf8')).trim().split('\n').map(JSON.parse)
          .find((row) => row.kind === 'object_end' && row.object_name === result.aux_id)
        await appendFile(eventsPath, `${canonicalLeanJson(event)}\n`)
      } else {
        await appendFile(join(files.runDir, 'control', 'auxiliary_usage.jsonl'),
          canonicalLeanJson({ schema_version: 'qbt-auxiliary-usage/v1', aux_id: result.aux_id,
            generation: 1, active_seconds: 999, usage: result.usage }))
      }

      await expect(commitAuxiliaryResult({ runDir: files.runDir,
        auxId: files.published.aux_id, generation: 1, resultFile,
        publishDisposition })).rejects.toMatchObject({ code: 'AUXILIARY_TERMINAL_RECEIPT_MISMATCH' })
      await expect(readActionBudget(files.runDir, files.published.aux_id, 1))
        .resolves.toMatchObject({ status: 'reserved' })
    },
  )

  it.each(['forged_usage', 'conflicting_object_ends'])(
    'rejects %s before a fresh terminal commit mutates canonical state', async (mode) => {
      const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
      const { files, result, resultFile, publishDisposition } = prepared
      if (mode === 'forged_usage') {
        await appendFile(join(files.runDir, 'control', 'auxiliary_usage.jsonl'),
          canonicalLeanJson({ schema_version: 'qbt-auxiliary-usage/v1', aux_id: result.aux_id,
            generation: 1, active_seconds: 999, usage: result.usage }))
      } else {
        const eventsPath = join(files.runDir, 'events.jsonl')
        for (const status of ['failed', 'blocked']) await appendFile(eventsPath,
          `${canonicalLeanJson({ kind: 'object_end', unit_kind: 'auxiliary',
            object_name: result.aux_id, attempt: 1, status,
            timestamp: result.finished_at })}\n`)
      }

      await expect(commitAuxiliaryResult({ runDir: files.runDir,
        auxId: files.published.aux_id, generation: 1, resultFile,
        publishDisposition })).rejects.toMatchObject({ code: 'AUXILIARY_TERMINAL_RECEIPT_MISMATCH' })
      await expect(readFile(join(files.runDir, 'auxiliary', result.aux_id, 'result.json')))
        .rejects.toMatchObject({ code: 'ENOENT' })
      await expect(readFile(join(files.runDir, 'auxiliary', result.aux_id, 'attempts', '1',
        'terminal_actor_receipt.json'))).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(readActionBudget(files.runDir, result.aux_id, 1))
        .resolves.toMatchObject({ status: 'reserved' })
    },
  )
})
