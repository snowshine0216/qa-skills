import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS, NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'
import { applyOperatorExtraKeys } from '../../lib/evidence/applyOperatorExtraKeys.mjs'
import {
  decideOperatorExtraKeys,
  parseOperatorExtraKeyTokens,
  readOperatorExtraKeyCli,
  unionOperatorExtraKeys,
} from '../../lib/evidence/operatorExtraKeys.mjs'

const APPLY = fileURLToPath(new URL('../../lib/evidence/applyOperatorExtraKeys.mjs', import.meta.url))
const PARSE = fileURLToPath(new URL('../../lib/evidence/operatorExtraKeys.mjs', import.meta.url))
const REPO_ROOT = repoRoot()
const RUN_SH = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'scripts', 'run.sh')

const dirs = []
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'fqpo-extra-keys-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function writeState(runDir, task, run) {
  writeFileSync(join(runDir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`)
  writeFileSync(join(runDir, 'run.json'), `${JSON.stringify(run, null, 2)}\n`)
}

function cliEnv(rawTokens) {
  return {
    FQPO_EXTRA_KEYS_CLI: '1',
    FQPO_EXTRA_KEYS: Array.isArray(rawTokens) ? rawTokens.join('\n') : String(rawTokens),
  }
}

describe('parseOperatorExtraKeyTokens', () => {
  it('repeatable values union, uppercase, and dedupe', () => {
    expect(parseOperatorExtraKeyTokens(['bcin-9707', 'BCIN-1234', 'BCIN-9707'])).toEqual({
      ok: true,
      keys: ['BCIN-9707', 'BCIN-1234'],
    })
  })

  it('splits comma-separated values and trims whitespace', () => {
    expect(parseOperatorExtraKeyTokens([' BCIN-9707 , BCIN-1234 '])).toEqual({
      ok: true,
      keys: ['BCIN-9707', 'BCIN-1234'],
    })
  })

  it('mixes repeatable flags with comma-separated values', () => {
    expect(parseOperatorExtraKeyTokens(['bcin-9707', 'BCIN-1234, BCIN-5678'])).toEqual({
      ok: true,
      keys: ['BCIN-9707', 'BCIN-1234', 'BCIN-5678'],
    })
  })

  it.each([
    ['empty token', ['']],
    ['empty comma token', ['BCIN-9707,']],
    ['bare number', ['1676']],
    ['PR number', ['PR-1676']],
    ['path', ['./path']],
    ['query', ['key=BCIN-9707']],
    ['missing value', []],
  ])('malformed %s is an error and yields no keys', (_label, tokens) => {
    const parsed = parseOperatorExtraKeyTokens(tokens)
    expect(parsed.ok).toBe(false)
    expect(parsed.keys).toEqual([])
    expect(parsed.error).toMatch(/--extra-key/)
  })
})

describe('unionOperatorExtraKeys', () => {
  it('is add-only: existing keys stay, new keys append, nothing is removed', () => {
    expect(unionOperatorExtraKeys(['BCIN-9707', 'BCIN-1111'], ['BCIN-1234', 'BCIN-9707']))
      .toEqual(['BCIN-9707', 'BCIN-1111', 'BCIN-1234'])
  })
})

describe('readOperatorExtraKeyCli', () => {
  it('treats inherited FQPO_EXTRA_KEYS without the CLI marker as absent', () => {
    expect(readOperatorExtraKeyCli({ FQPO_EXTRA_KEYS: 'BCIN-9707' })).toEqual({
      present: false,
      rawTokens: undefined,
    })
  })

  it('reads CLI tokens only when the short-lived marker is set', () => {
    expect(readOperatorExtraKeyCli(cliEnv(['BCIN-9707', 'BCIN-1234']))).toEqual({
      present: true,
      rawTokens: ['BCIN-9707', 'BCIN-1234'],
    })
  })
})

describe('decideOperatorExtraKeys', () => {
  it('not frozen + keys stamps the union', () => {
    const decision = decideOperatorExtraKeys({
      task: { operator_extra_keys: ['BCIN-9707'] },
      rawTokens: ['BCIN-1234'],
    })
    expect(decision).toEqual({ action: 'stamp', keys: ['BCIN-9707', 'BCIN-1234'] })
  })

  it('already-stamped union is add-only', () => {
    const decision = decideOperatorExtraKeys({
      task: { operator_extra_keys: ['BCIN-9707', 'BCIN-1111'] },
      rawTokens: ['BCIN-1234', 'bcin-9707'],
    })
    expect(decision.action).toBe('stamp')
    expect(decision.keys).toEqual(['BCIN-9707', 'BCIN-1111', 'BCIN-1234'])
  })

  it('omitted flag keeps the existing stamp', () => {
    expect(decideOperatorExtraKeys({
      task: { operator_extra_keys: ['BCIN-9707'] },
    })).toEqual({ action: 'keep', keys: ['BCIN-9707'] })
  })

  it('malformed tokens are an error and leave the stamp unchanged', () => {
    const decision = decideOperatorExtraKeys({
      task: { operator_extra_keys: ['BCIN-9707'] },
      rawTokens: ['1676'],
    })
    expect(decision.action).toBe('error')
    expect(decision.keys).toEqual(['BCIN-9707'])
    expect(decision.error).toMatch(/--extra-key/)
  })

  it('frozen-bound + new key refuses and does not include the new key', () => {
    const decision = decideOperatorExtraKeys({
      task: {
        operator_extra_keys: ['BCIN-9707'],
        frozen_evidence: { manifest_path: '/lock.json' },
      },
      rawTokens: ['BCIN-1234'],
    })
    expect(decision.action).toBe('refuse')
    expect(decision.keys).toEqual(['BCIN-9707'])
    expect(decision.error).toMatch(/frozen/i)
    expect(decision.keys).not.toContain('BCIN-1234')
  })

  it('frozen-bound + only already-stamped keys keeps', () => {
    expect(decideOperatorExtraKeys({
      task: {
        operator_extra_keys: ['BCIN-9707'],
        frozen_evidence: { manifest_path: '/lock.json' },
      },
      rawTokens: ['bcin-9707'],
    })).toEqual({ action: 'keep', keys: ['BCIN-9707'] })
  })

  it('frozen-bound first extra key refuses', () => {
    const decision = decideOperatorExtraKeys({
      task: { frozen_evidence: { manifest_path: '/lock.json' } },
      rawTokens: ['BCIN-9707'],
    })
    expect(decision.action).toBe('refuse')
    expect(decision.keys).toEqual([])
  })
})

describe('applyOperatorExtraKeys', () => {
  it('unions CLI keys onto task.operator_extra_keys', async () => {
    const runDir = tempDir()
    writeState(runDir, { feature_id: 'BCIN-9016', operator_extra_keys: ['BCIN-9707'] }, { run_key: 'live' })
    const result = await applyOperatorExtraKeys({
      featureId: 'BCIN-9016',
      runDir,
      env: cliEnv(['BCIN-1234']),
    })
    expect(result.action).toBe('stamp')
    expect(readJson(join(runDir, 'task.json')).operator_extra_keys).toEqual(['BCIN-9707', 'BCIN-1234'])
  })

  it('frozen-bound new key throws and does not change disk', async () => {
    const runDir = tempDir()
    const task = {
      feature_id: 'BCIN-FROZEN',
      frozen_evidence: { manifest_path: '/lock.json' },
    }
    const run = { run_key: 'frozen' }
    writeState(runDir, task, run)
    const beforeTask = readFileSync(join(runDir, 'task.json'), 'utf8')
    const beforeRun = readFileSync(join(runDir, 'run.json'), 'utf8')

    await expect(applyOperatorExtraKeys({
      featureId: 'BCIN-FROZEN',
      runDir,
      env: cliEnv(['BCIN-9707']),
    })).rejects.toThrow(/frozen/i)

    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(beforeRun)
    expect(readJson(join(runDir, 'task.json')).operator_extra_keys).toBeUndefined()
  })

  it('inherited env without the CLI marker does not stamp', async () => {
    const runDir = tempDir()
    writeState(runDir, { feature_id: 'BCIN-ENV' }, { run_key: 'env' })
    const result = await applyOperatorExtraKeys({
      featureId: 'BCIN-ENV',
      runDir,
      env: { FQPO_EXTRA_KEYS: 'BCIN-9707' },
    })
    expect(result.action).toBe('keep')
    expect(readJson(join(runDir, 'task.json')).operator_extra_keys).toBeUndefined()
  })

  it('CLI --validate rejects a malformed token without a run dir', () => {
    const result = spawnSync(process.execPath, [PARSE, '--validate'], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
      env: { ...process.env, ...cliEnv(['1676']) },
    })
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/--extra-key/)
  })

  it('CLI without args is a usage error', () => {
    const result = spawnSync(process.execPath, [APPLY], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
    })
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/ISSUE_KEY/)
  })
})

describe('run.sh --extra-key front door', () => {
  it('pipeline missing value is a usage error, not an unknown option', { timeout: 70_000 }, () => {
    const result = spawnSync('bash', [RUN_SH, 'BCIN-1', '--extra-key'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env },
    })
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/--extra-key requires a value/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/Unknown option/)
  })

  it('refine missing value is a usage error, not an unknown option', { timeout: 70_000 }, () => {
    const result = spawnSync('bash', [RUN_SH, '--refine', 'BCIN-1', '--extra-key'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env },
    })
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/--extra-key requires a value/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/Unknown option/)
  })

  it('pipeline malformed token fails before a run is minted', { timeout: 70_000 }, () => {
    const result = spawnSync('bash', [RUN_SH, 'BCIN-1', '--extra-key', '1676'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, FQPO_RUN_DIR: tempDir() },
    })
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/--extra-key/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/^RUN_DIR:/m)
  })
})
