import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  dispatchReceiptPath,
  resolveRuntimeAgentModel,
} from '../agentRegistry.mjs'

const roots = []
const sandbox = () => {
  const root = mkdtempSync(join(tmpdir(), 'dispatch-receipt-'))
  roots.push(root)
  return root
}

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

function write(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value)}\n`, 'utf8')
}

function writeText(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value, 'utf8')
}

const coordinates = (root) => ({
  agentId: 'jira',
  agentName: 'qa-evidence-jira',
  outputPath: join(root, 'phase1_jira_output.md'),
})

describe('parent-attested native dispatch receipts', () => {
  it('uses a validated receipt ahead of a declared profile', async () => {
    const root = sandbox()
    const call = coordinates(root)
    write(dispatchReceiptPath(call.outputPath), {
      schema_version: 1,
      runtime: 'codex',
      agent_id: call.agentId,
      agent_type: call.agentName,
      model: 'gpt-6.1-sol',
      model_source: 'parent_attested_runtime',
      profile_digest: 'sha256:abc',
      dispatched_at: '2026-08-03T01:00:00.000Z',
      output_path: call.outputPath,
    })

    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'codex', repoRoot: root })

    expect(resolved).toMatchObject({
      modelSource: 'dispatch_receipt',
      model: { measurable: true, value: 'gpt-6.1-sol' },
      receiptStatus: 'validated',
    })
  })

  it('accepts a parent-attested model when the optional profile digest is unavailable', async () => {
    const root = sandbox()
    const call = coordinates(root)
    write(dispatchReceiptPath(call.outputPath), {
      schema_version: 1,
      runtime: 'codex',
      agent_id: call.agentId,
      agent_type: call.agentName,
      model: 'gpt-6-luna',
      model_source: 'parent_attested_runtime',
      profile_digest: '',
      dispatched_at: '2026-08-03T01:00:00.000Z',
      output_path: call.outputPath,
    })

    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'codex', repoRoot: root })

    expect(resolved).toMatchObject({
      modelSource: 'dispatch_receipt',
      model: { measurable: true, value: 'gpt-6-luna' },
      modelFamily: 'luna',
      receiptStatus: 'validated',
      profileDigestStatus: 'unavailable',
      warning: null,
    })
  })

  it('rejects a self-authored or mismatched receipt and reports why', async () => {
    const root = sandbox()
    const call = coordinates(root)
    write(dispatchReceiptPath(call.outputPath), {
      schema_version: 1,
      runtime: 'codex',
      agent_id: 'different-call',
      agent_type: call.agentName,
      model: 'gpt-6.1-sol',
      model_source: 'self_reported',
      profile_digest: 'sha256:abc',
      dispatched_at: '2026-08-03T01:00:00.000Z',
      output_path: call.outputPath,
    })

    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'codex', repoRoot: root })

    expect(resolved.receiptStatus).toBe('invalid')
    expect(resolved.warning).toMatch(/agent_id|parent-attested/)
    expect(resolved.modelSource).not.toBe('dispatch_receipt')
  })

  it.each([
    ['unknown runtime', { runtime: 'unknown', model: 'gpt-5.6-sol' }, null],
    ['unknown model', { runtime: 'codex', model: 'unknown' }, 'codex'],
  ])('rejects a parent receipt carrying an %s placeholder', async (_, placeholders, requestedRuntime) => {
    const root = sandbox()
    const call = coordinates(root)
    write(dispatchReceiptPath(call.outputPath), {
      schema_version: 1,
      runtime: placeholders.runtime,
      agent_id: call.agentId,
      agent_type: call.agentName,
      model: placeholders.model,
      model_source: 'parent_attested_runtime',
      profile_digest: '',
      dispatched_at: '2026-08-03T01:00:00.000Z',
      output_path: call.outputPath,
    })

    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: requestedRuntime, repoRoot: root })

    expect(resolved.receiptStatus).toBe('invalid')
    expect(resolved.warning).toMatch(/runtime|model/)
    expect(resolved.modelSource).not.toBe('dispatch_receipt')
  })

  it('rejects a non-Codex runtime paired with a Codex model alias', async () => {
    const root = sandbox()
    const call = coordinates(root)
    write(dispatchReceiptPath(call.outputPath), {
      schema_version: 1,
      runtime: 'claude',
      agent_id: call.agentId,
      agent_type: call.agentName,
      model: 'gpt-6.1-sol',
      model_source: 'parent_attested_runtime',
      profile_digest: '',
      dispatched_at: '2026-08-03T01:00:00.000Z',
      output_path: call.outputPath,
    })

    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: null, repoRoot: root })

    expect(resolved.receiptStatus).toBe('invalid')
    expect(resolved.warning).toMatch(/runtime|model/)
  })

  it('never measures a Codex dispatch from its role file; no receipt is unmeasurable (ADR 0038)', async () => {
    const root = sandbox()
    const call = coordinates(root)
    writeText(join(root, '.codex/agents/qa-evidence-jira.toml'), 'model = "gpt-5.6-terra"\n')

    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'codex', repoRoot: root })

    expect(resolved).toMatchObject({
      modelSource: 'unknown_codex_profile',
      model: { measurable: false, value: null },
      receiptStatus: 'missing',
    })
  })

  it('reports a validated gpt-6.1-sol receipt under the sol family', async () => {
    const root = sandbox()
    const call = coordinates(root)
    write(dispatchReceiptPath(call.outputPath), {
      schema_version: 1, runtime: 'codex', agent_id: call.agentId, agent_type: call.agentName,
      model: 'gpt-6.1-sol', model_source: 'parent_attested_runtime',
      dispatched_at: '2026-10-14T01:00:00.000Z', output_path: call.outputPath,
    })
    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'codex', repoRoot: root })
    expect(resolved).toMatchObject({ modelSource: 'dispatch_receipt', modelFamily: 'sol', receiptStatus: 'validated' })
  })

  it.each(['gpt-5.6-terra', 'gpt-6-terra'])('rejects a Codex receipt naming terra (%s)', async (model) => {
    const root = sandbox()
    const call = coordinates(root)
    write(dispatchReceiptPath(call.outputPath), {
      schema_version: 1, runtime: 'codex', agent_id: call.agentId, agent_type: call.agentName,
      model, model_source: 'parent_attested_runtime',
      dispatched_at: '2026-10-14T01:00:00.000Z', output_path: call.outputPath,
    })
    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'codex', repoRoot: root })
    expect(resolved.receiptStatus).toBe('invalid')
    expect(resolved.warning).toMatch(/terra/)
    expect(resolved.model).toMatchObject({ measurable: false })
  })

  it('reports honest unknown when runtime is unknown instead of borrowing Sonnet', async () => {
    const root = sandbox()
    const call = coordinates(root)
    writeText(join(root, '.github/agents/qa-evidence-jira.agent.md'), '---\nmodel: sonnet\n---\n')

    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: null, repoRoot: root })

    expect(resolved.modelSource).toBe('unknown_runtime')
    expect(resolved.model).toMatchObject({ measurable: false, value: null })
  })

  it.each(['grok-4.6', 'grok-4.5'])(
    'uses a validated Grok receipt attested as %s',
    async (model) => {
      const root = sandbox()
      const call = coordinates(root)
      write(dispatchReceiptPath(call.outputPath), {
        schema_version: 1,
        runtime: 'grok',
        agent_id: call.agentId,
        agent_type: call.agentName,
        model,
        model_source: 'parent_attested_runtime',
        profile_digest: '',
        dispatched_at: '2026-08-03T01:00:00.000Z',
        output_path: call.outputPath,
      })

      const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'grok', repoRoot: root })

      expect(resolved).toMatchObject({
        modelSource: 'dispatch_receipt',
        model: { measurable: true, value: model },
        receiptStatus: 'validated',
      })
    },
  )

  it.each(['opus', 'gpt-5.6-sol'])(
    'rejects a Grok receipt carrying %s',
    async (model) => {
      const root = sandbox()
      const call = coordinates(root)
      write(dispatchReceiptPath(call.outputPath), {
        schema_version: 1,
        runtime: 'grok',
        agent_id: call.agentId,
        agent_type: call.agentName,
        model,
        model_source: 'parent_attested_runtime',
        profile_digest: '',
        dispatched_at: '2026-08-03T01:00:00.000Z',
        output_path: call.outputPath,
      })

      const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'grok', repoRoot: root })

      expect(resolved.receiptStatus).toBe('invalid')
      expect(resolved.warning).toMatch(/runtime|model/)
      expect(resolved.modelSource).not.toBe('dispatch_receipt')
    },
  )

  it('does not borrow a Claude pin when Grok has no receipt', async () => {
    const root = sandbox()
    const call = coordinates(root)
    writeText(join(root, '.github/agents/qa-evidence-jira.agent.md'), '---\nmodel: opus\n---\n')
    writeText(join(root, '.claude/agents/qa-evidence-jira.agent.md'), '---\nmodel: opus\n---\n')

    const resolved = await resolveRuntimeAgentModel({ ...call, runtime: 'grok', repoRoot: root })

    expect(resolved.receiptStatus).toBe('missing')
    expect(resolved.modelSource).toBe('unknown_grok_session')
    expect(resolved.model).toMatchObject({ measurable: false, value: null })
  })
})
