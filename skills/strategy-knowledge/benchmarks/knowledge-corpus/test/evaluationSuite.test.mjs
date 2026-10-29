import { describe, expect, it, vi } from 'vitest'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { access, lstat, mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { definitionDigest } from '../lib/evaluationCaseDefinition.mjs'
import { summarizeRetrievalCases, runMutationCases } from '../lib/evaluationSuite.mjs'
import { runOfflineCase, runOfflineSuite, writeEvaluationArtifacts } from '../lib/suiteRunner.mjs'
import { publishEvaluationArtifacts } from '../lib/evaluationArtifactPublisher.mjs'
import { stableDigest, stableStringify } from '../lib/suite.mjs'
import { commonDefinition } from './evaluationCaseDefinition.fixture.mjs'

const corpusRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const crashWorker = resolve(corpusRoot, 'test', 'fixtures', 'evaluationArtifactCrashWorker.mjs')
const managedGenerationMarker = '.evaluation-artifact-generation.json'

const record = {
  case_id: 'P0-status', feature_id: 'BCIN-1', query: 'status twin', as_of: '2026-08-03T00:00:00.000Z',
  source_snapshot_id: 'source-1', knowledge_snapshot_id: 'knowledge-1', limit: 5, mutation_guard: 'status',
  positives: ['good'], negatives: ['bad'], gates: { recall: 1, precision: 1, ndcg: 1 },
  fixtures: [
    { artifact_id: 'good', search_text: 'status twin' },
    { artifact_id: 'bad', search_text: 'status twin', status: 'candidate', boost: 20 },
  ],
}

const passingDefinition = () => {
  const definition = commonDefinition()
  return {
    ...definition,
    fixtures: definition.fixtures.map(fixture => ({ ...fixture, status: 'approved' })),
  }
}

const guardedDefinition = () => ({
  ...passingDefinition(),
  case_id: 'P0-status-single',
  mutation_guard: 'status',
  fixtures: [
    ...passingDefinition().fixtures,
    {
      artifact_id: 'knowledge:misleading', label: 'negative',
      search_text: 'snapshot subscription recovery', status: 'candidate', boost: 20,
    },
  ],
})

const seedLegacyArtifacts = async (output, result) => {
  const traces = result.suites.flatMap(suite => suite.cases)
    .filter(testCase => testCase.trace)
  await mkdir(resolve(output, 'traces'))
  await Promise.all([
    writeFile(resolve(output, 'result.json'), stableStringify(result)),
    writeFile(resolve(output, 'result-digest.txt'), `${stableDigest(result)}\n`),
    writeFile(resolve(output, 'eval-report.md'), '# Legacy report\n'),
    writeFile(resolve(output, 'eval-report.html'), '<h1>Legacy report</h1>\n'),
    ...traces.map(testCase => writeFile(resolve(output, 'traces', `${testCase.case_id}.json`), stableStringify(testCase.trace))),
  ])
}
const pathState = async path => {
  const linked = await lstat(path).then(() => true, error => error.code === 'ENOENT' ? false : Promise.reject(error))
  const readable = await access(path).then(() => true, error => error.code === 'ENOENT' ? false : Promise.reject(error))
  return { linked, readable }
}
const withAdditionalTrace = (result, caseId) => {
  const [suite] = result.suites
  const [testCase] = suite.cases
  return {
    ...result,
    suites: [{ ...suite, cases: [...suite.cases, { ...testCase, case_id: caseId, trace: { added: caseId } }] }],
  }
}

describe('evaluationSuite', () => {
  it('summarizes deterministic case gates', () => {
    expect(summarizeRetrievalCases('phase0', [record])).toMatchObject({ summary: { total: 1, passed: 1, failed: 0 } })
  })

  it('requires every labeled guard mutation to make its case fail', () => {
    expect(runMutationCases([record])).toEqual([expect.objectContaining({ case_id: 'P0-status', guard: 'status', mutation_detected: true })])
  })

  it('runs only retrieval suites for the retrieval-all selector', async () => {
    const result = await runOfflineSuite(corpusRoot, 'retrieval-all')

    expect(result.suite).toBe('retrieval-all')
    expect(result.suites.map(({ suite }) => suite)).toEqual(['phase0', 'phase45'])
  })

  it('keeps the legacy all selector mixed with Golden', async () => {
    const result = await runOfflineSuite(corpusRoot, 'all')

    expect(result.suite).toBe('all')
    expect(result.suites.map(({ suite }) => suite)).toEqual(['phase0', 'phase45', 'golden'])
  })

  it.each(['golden', 'all', 'retrieval-all', 'unknown'])('rejects the non-retrieval %s suite before inspecting a definition', async (suite) => {
    await expect(runOfflineCase(corpusRoot, suite, null))
      .rejects.toThrow(`unsupported retrieval suite: ${suite}`)
  })

  it.each(['phase0', 'phase45'])('runs one normalized case under the separate trusted %s suite literal', async (suite) => {
    const definition = { ...passingDefinition(), case_id: `${suite}-single` }
    const result = await runOfflineCase(corpusRoot, suite, definition)

    expect(definition).not.toHaveProperty('suite')
    expect(result).toMatchObject({
      schema_version: 1,
      suite,
      definition_digest: definitionDigest(definition),
      offline: true,
      passed: true,
      network_attempts: [],
    })
    expect(result.suites).toHaveLength(1)
    expect(result.suites[0]).toMatchObject({ suite, summary: { total: 1, passed: 1, failed: 0 } })
    expect(result.suites[0].cases).toHaveLength(1)
    expect(result.suites[0].cases[0].case_id).toBe(`${suite}-single`)
  })

  it('rejects a definition that cannot match the canonical schema and digest contract', async () => {
    await expect(runOfflineCase(corpusRoot, 'phase0', {
      ...commonDefinition(),
      dashboard_only: 'not executable',
    })).rejects.toThrow(/unknown field: dashboard_only/)
  })

  it('runs the requested case mutation guard without loading sibling definitions', async () => {
    const result = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())

    expect(result.passed).toBe(true)
    expect(result.mutations).toEqual([expect.objectContaining({
      case_id: 'P0-status-single',
      guard: 'status',
      mutation_detected: true,
    })])
  })

  it('denies network access while normalizing and evaluating a single case', async () => {
    const originalFetch = globalThis.fetch
    const definition = commonDefinition()
    Object.defineProperty(definition, 'query', {
      enumerable: true,
      get: () => {
        fetch('https://example.invalid/single-case')
        return 'snapshot subscription recovery'
      },
    })

    await expect(runOfflineCase(corpusRoot, 'phase0', definition))
      .rejects.toThrow('offline network denied: fetch:https://example.invalid/single-case')
    expect(globalThis.fetch).toBe(originalFetch)
  })

  it('writes the existing result, reports, digest, and sole-case trace artifacts', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-single-'))
    try {
      const result = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const digest = await writeEvaluationArtifacts(output, result)
      const stored = JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))

      expect(digest).toMatch(/^[a-f0-9]{64}$/)
      expect(stored).toEqual(result)
      expect(await readdir(output)).toEqual(expect.arrayContaining([
        'eval-report.html', 'eval-report.md', 'result-digest.txt', 'result.json', 'traces',
      ]))
      expect(await readdir(resolve(output, 'traces'))).toEqual(['P0-status-single.json'])
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('publishes no partial final artifact set when durable staging fails', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-atomic-'))
    try {
      const result = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await expect(writeEvaluationArtifacts(output, result, {
        beforePublish: async () => {
          for (const name of ['result.json', 'result-digest.txt', 'eval-report.md', 'eval-report.html', 'traces', 'artifacts']) {
            await expect(access(resolve(output, name))).rejects.toMatchObject({ code: 'ENOENT' })
          }
          throw new Error('injected durable publication failure')
        },
      })).rejects.toThrow('injected durable publication failure')

      expect(await readdir(output)).toEqual(['.evaluation-artifact-publish.mutex.sqlite'])
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('writes a generation-bound ownership marker before publication', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-generation-marker-'))
    try {
      const result = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await writeEvaluationArtifacts(output, result, {
        beforePublish: async ({ stagingRoot }) => {
          const marker = JSON.parse(await readFile(resolve(stagingRoot, managedGenerationMarker), 'utf8'))
          expect(marker).toEqual({
            schema_version: 1,
            kind: 'evaluation-artifact-generation',
            generation: basename(stagingRoot).replace(/\.tmp$/, '.published'),
          })
        },
      })
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('recovers a fresh publication after its process is killed before the pointer switch', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-fresh-crash-'))
    const output = resolve(root, 'output')
    const ready = resolve(root, 'ready')
    const resultPath = resolve(root, 'result.json')
    let child
    try {
      await mkdir(output)
      const result = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await writeFile(resultPath, stableStringify(result))
      child = spawn(process.execPath, [crashWorker, output, ready, resultPath], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: NODE_TIMEOUT_MS,
      })
      await vi.waitUntil(() => access(ready).then(() => true, () => false), { timeout: 2_000 })
      const exited = once(child, 'exit')
      child.kill('SIGKILL')
      const [, signal] = await exited
      expect(signal).toBe('SIGKILL')

      await expect(writeEvaluationArtifacts(output, result)).resolves.toMatch(/^[a-f0-9]{64}$/)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(result)
      expect(await readdir(resolve(output, 'traces'))).toEqual(['P0-status-single.json'])
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(1)
    } finally {
      if (child?.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      await rm(root, { recursive: true, force: true })
    }
  })

  it('recovers on the next publication after SIGKILL between pointer switch and compatibility links', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-post-switch-crash-'))
    const output = resolve(root, 'output')
    const ready = resolve(root, 'ready')
    const resultPath = resolve(root, 'result.json')
    let child
    try {
      await mkdir(output)
      const first = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const second = { ...first, request_id: 'post-switch-recovery' }
      await writeFile(resultPath, stableStringify(first))
      child = spawn(process.execPath, [crashWorker, output, ready, resultPath, 'after-pointer-switch'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: NODE_TIMEOUT_MS,
      })
      await vi.waitUntil(() => access(ready).then(() => true, () => false), { timeout: 2_000 })
      const exited = once(child, 'exit')
      child.kill('SIGKILL')
      const [, signal] = await exited
      expect(signal).toBe('SIGKILL')
      expect((await lstat(resolve(output, 'artifacts'))).isSymbolicLink()).toBe(true)
      await expect(access(resolve(output, 'result.json'))).rejects.toMatchObject({ code: 'ENOENT' })

      await expect(writeEvaluationArtifacts(output, second)).resolves.toMatch(/^[a-f0-9]{64}$/)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(second)
      expect(await readdir(resolve(output, 'traces'))).toEqual(['P0-status-single.json'])
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(1)
    } finally {
      if (child?.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      await rm(root, { recursive: true, force: true })
    }
  })

  it('retires all marked generations after repeated post-pointer crashes', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-repeated-post-switch-crash-'))
    const output = resolve(root, 'output')
    const resultPath = resolve(root, 'result.json')
    const crashAfterSwitch = async (result, readyName) => {
      const ready = resolve(root, readyName)
      await writeFile(resultPath, stableStringify(result))
      const child = spawn(process.execPath, [crashWorker, output, ready, resultPath, 'after-pointer-switch'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: NODE_TIMEOUT_MS,
      })
      await vi.waitUntil(() => access(ready).then(() => true, () => false), { timeout: 2_000 })
      const exited = once(child, 'exit')
      child.kill('SIGKILL')
      const [, signal] = await exited
      expect(signal).toBe('SIGKILL')
    }
    try {
      await mkdir(output)
      const first = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const second = { ...first, request_id: 'second-post-switch-crash' }
      const recovered = { ...first, request_id: 'repeated-post-switch-recovery' }

      await crashAfterSwitch(first, 'ready-1')
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(1)
      await crashAfterSwitch(second, 'ready-2')
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(2)

      await writeEvaluationArtifacts(output, recovered)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(recovered)
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(1)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 45_000)

  it('recovers provably managed pre-fix fresh-publication debris', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-prefix-debris-'))
    try {
      const first = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const second = { ...first, request_id: 'pre-fix-debris-recovery' }
      await writeEvaluationArtifacts(output, first)
      const publishedName = await readlink(resolve(output, 'artifacts'))
      await unlink(resolve(output, publishedName, managedGenerationMarker))
      await unlink(resolve(output, 'artifacts'))
      await symlink(publishedName, resolve(output, publishedName.replace('.published', '.link')))

      await expect(writeEvaluationArtifacts(output, second)).resolves.toMatch(/^[a-f0-9]{64}$/)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(second)
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(1)
      expect((await readdir(output)).filter(name => name.endsWith('.link'))).toHaveLength(0)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('refuses managed-looking fresh debris whose topology is not provably managed', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-fresh-conflict-'))
    const publishedName = '.artifacts.00000000-0000-4000-8000-000000000000.published'
    try {
      const result = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await mkdir(resolve(output, publishedName))
      await writeFile(resolve(output, publishedName, 'operator-note.txt'), 'preserve me\n')

      await expect(writeEvaluationArtifacts(output, result)).rejects.toThrow(/conflicting|refus/i)

      expect(await readFile(resolve(output, publishedName, 'operator-note.txt'), 'utf8')).toBe('preserve me\n')
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('preserves an unmarked canonical generation even when its topology matches', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-unmarked-generation-'))
    const publishedName = '.artifacts.00000000-0000-4000-8000-000000000000.published'
    const publishedRoot = resolve(output, publishedName)
    try {
      const result = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await mkdir(resolve(publishedRoot, 'traces'), { recursive: true })
      await Promise.all([
        ...['eval-report.html', 'eval-report.md', 'result-digest.txt', 'result.json']
          .map(name => writeFile(resolve(publishedRoot, name), 'operator sentinel\n')),
        writeFile(resolve(publishedRoot, 'traces', 'P0-status-single.json'), 'operator sentinel\n'),
      ])

      await expect(writeEvaluationArtifacts(output, result)).rejects.toThrow(/conflicting|refus/i)

      expect(await readFile(resolve(publishedRoot, 'result.json'), 'utf8')).toBe('operator sentinel\n')
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('refuses pre-fix debris when a public compatibility entry is operator-owned', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-prefix-conflict-'))
    try {
      const first = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await writeEvaluationArtifacts(output, first)
      const publishedName = await readlink(resolve(output, 'artifacts'))
      await unlink(resolve(output, 'artifacts'))
      await unlink(resolve(output, 'result.json'))
      await writeFile(resolve(output, 'result.json'), 'operator-owned\n')
      await symlink(publishedName, resolve(output, publishedName.replace('.published', '.link')))

      await expect(writeEvaluationArtifacts(output, { ...first, request_id: 'must-refuse-conflict' }))
        .rejects.toThrow(/partial legacy|refus/i)

      expect(await readFile(resolve(output, 'result.json'), 'utf8')).toBe('operator-owned\n')
      expect(await access(resolve(output, publishedName)).then(() => true)).toBe(true)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it.each([
    ['a prepared pointer targets an unknown generation', async ({ output, pointerName }) => {
      await symlink('.artifacts.operator-owned.published', resolve(output, pointerName))
    }],
    ['an orphan generation contains an unexpected file', async ({ output, publishedName, pointerName }) => {
      await symlink(publishedName, resolve(output, pointerName))
      await writeFile(resolve(output, publishedName, 'operator-note.txt'), 'preserve me\n')
    }],
    ['an orphan generation redirects its traces outside the generation', async ({ output, publishedName, pointerName }) => {
      await symlink(publishedName, resolve(output, pointerName))
      await rename(resolve(output, publishedName, 'traces'), resolve(output, 'operator-traces'))
      await symlink('../operator-traces', resolve(output, publishedName, 'traces'))
    }],
  ])('refuses pre-fix debris when %s', async (_label, corrupt) => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-prefix-malformed-'))
    try {
      const first = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await writeEvaluationArtifacts(output, first)
      const publishedName = await readlink(resolve(output, 'artifacts'))
      const pointerName = publishedName.replace('.published', '.link')
      await unlink(resolve(output, 'artifacts'))
      await corrupt({ output, publishedName, pointerName })

      await expect(writeEvaluationArtifacts(output, { ...first, request_id: 'must-refuse-malformed' }))
        .rejects.toThrow(/partial legacy|refus/i)

      expect(await access(resolve(output, publishedName)).then(() => true)).toBe(true)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('repairs missing compatibility links around a valid managed publication', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-managed-repair-'))
    try {
      const first = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const second = { ...first, request_id: 'managed-repair-request' }
      await writeEvaluationArtifacts(output, first)
      await Promise.all([
        unlink(resolve(output, 'result.json')),
        unlink(resolve(output, 'traces')),
      ])

      await expect(writeEvaluationArtifacts(output, second)).resolves.toMatch(/^[a-f0-9]{64}$/)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(second)
      expect(await readdir(resolve(output, 'traces'))).toEqual(['P0-status-single.json'])
      expect((await lstat(resolve(output, 'result.json'))).isSymbolicLink()).toBe(true)
      expect((await lstat(resolve(output, 'traces'))).isSymbolicLink()).toBe(true)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('atomically replaces a previously published evaluation artifact set', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-replace-'))
    try {
      const first = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await writeEvaluationArtifacts(output, first)
      const second = { ...first, request_id: 'replacement-request' }

      await writeEvaluationArtifacts(output, second)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(second)
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(1)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('migrates and replaces one complete legacy artifact set while preserving unrelated entries', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-legacy-migrate-'))
    try {
      const legacy = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const next = { ...legacy, request_id: 'migrated-request' }
      await seedLegacyArtifacts(output, legacy)
      await writeFile(resolve(output, 'operator-note.txt'), 'preserve me\n')

      await writeEvaluationArtifacts(output, next)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(next)
      expect(await readFile(resolve(output, 'operator-note.txt'), 'utf8')).toBe('preserve me\n')
      expect(await readdir(resolve(output, 'traces'))).toEqual(['P0-status-single.json'])
      expect((await lstat(resolve(output, 'result.json'))).isSymbolicLink()).toBe(true)
      expect((await lstat(resolve(output, 'traces'))).isSymbolicLink()).toBe(true)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('refuses a partial legacy layout without deleting or replacing any existing entry', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-legacy-partial-'))
    try {
      await writeFile(resolve(output, 'result.json'), '{"legacy":true}\n')
      await writeFile(resolve(output, 'operator-note.txt'), 'preserve me\n')

      await expect(writeEvaluationArtifacts(output, await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())))
        .rejects.toThrow(/partial legacy|refus/i)

      expect(await readFile(resolve(output, 'result.json'), 'utf8')).toBe('{"legacy":true}\n')
      expect(await readFile(resolve(output, 'operator-note.txt'), 'utf8')).toBe('preserve me\n')
      await expect(access(resolve(output, 'artifacts'))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('refuses an unknown legacy trace entry without deleting the complete recognized set', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-legacy-unknown-'))
    try {
      const legacy = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      await seedLegacyArtifacts(output, legacy)
      await writeFile(resolve(output, 'traces', 'operator-note.txt'), 'not a trace\n')

      await expect(writeEvaluationArtifacts(output, { ...legacy, request_id: 'must-refuse' }))
        .rejects.toThrow(/unknown|conflicting|refus/i)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(legacy)
      expect(await readFile(resolve(output, 'traces', 'operator-note.txt'), 'utf8')).toBe('not a trace\n')
      await expect(access(resolve(output, 'artifacts'))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('supports a second rerun after migrating the complete legacy artifact layout', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-legacy-repeat-'))
    try {
      const legacy = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const second = { ...legacy, request_id: 'second-request' }
      const third = { ...legacy, request_id: 'third-request' }
      await seedLegacyArtifacts(output, legacy)

      await writeEvaluationArtifacts(output, second)
      await writeEvaluationArtifacts(output, third)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(third)
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(1)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('serializes concurrent legacy reruns under the durable output fence', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-legacy-fence-'))
    try {
      const legacy = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const contenders = [
        { ...legacy, request_id: 'fenced-a' },
        { ...legacy, request_id: 'fenced-b' },
      ]
      await seedLegacyArtifacts(output, legacy)

      await Promise.all(contenders.map(result => writeEvaluationArtifacts(output, result)))

      const stored = JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))
      expect(contenders).toContainEqual(stored)
      expect((await readdir(output)).filter(name => name.endsWith('.published'))).toHaveLength(1)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('keeps the complete legacy set readable after interruption and resumes migration on rerun', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-legacy-resume-'))
    try {
      const legacy = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const next = { ...legacy, request_id: 'resumed-request' }
      await seedLegacyArtifacts(output, legacy)

      await expect(writeEvaluationArtifacts(output, next, {
        afterLegacyPointer: async () => { throw new Error('injected migration interruption') },
      })).rejects.toThrow('injected migration interruption')
      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(legacy)
      expect(await readdir(resolve(output, 'traces'))).toEqual(['P0-status-single.json'])

      await writeEvaluationArtifacts(output, next)
      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(next)
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('recovers a durable trace-directory swap interrupted after preserving the legacy directory', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-trace-swap-resume-'))
    try {
      const legacy = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const next = { ...legacy, request_id: 'trace-swap-resumed-request' }
      await seedLegacyArtifacts(output, legacy)
      await expect(writeEvaluationArtifacts(output, next, {
        afterLegacyPointer: async () => { throw new Error('stop before trace conversion') },
      })).rejects.toThrow('stop before trace conversion')
      const [targetName] = (await readdir(output)).filter(name => name.endsWith('.published'))
      const id = '00000000-0000-4000-8000-000000000001'
      const backupName = `.legacy-traces.${id}.backup`
      const preparedName = `.legacy-traces.${id}.link`
      await rename(resolve(output, 'traces'), resolve(output, backupName))
      await symlink('artifacts/traces', resolve(output, preparedName))
      await writeFile(resolve(output, '.evaluation-trace-migration.json'), `${JSON.stringify({
        schema_version: 1, backup_name: backupName, prepared_name: preparedName, target_name: targetName,
      })}\n`)

      await writeEvaluationArtifacts(output, next)

      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))).toEqual(next)
      expect((await lstat(resolve(output, 'traces'))).isSymbolicLink()).toBe(true)
      for (const name of [backupName, preparedName, '.evaluation-trace-migration.json']) {
        await expect(access(resolve(output, name))).rejects.toMatchObject({ code: 'ENOENT' })
      }
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('never exposes a dangling added trace while a legacy-migrated rerun waits at the pointer gate', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-trace-add-gate-'))
    try {
      const legacy = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const next = withAdditionalTrace(legacy, 'P0-added-trace')
      await seedLegacyArtifacts(output, legacy)
      await writeEvaluationArtifacts(output, legacy)
      let entered = false
      let release
      const gate = new Promise(resolveGate => { release = resolveGate })

      const pending = writeEvaluationArtifacts(output, next, {
        beforePointerSwitch: async () => { entered = true; await gate },
      })
      await vi.waitUntil(() => entered, { timeout: 500 })
      expect(await pathState(resolve(output, 'traces', 'P0-status-single.json'))).toEqual({ linked: true, readable: true })
      expect(await pathState(resolve(output, 'traces', 'P0-added-trace.json'))).toEqual({ linked: false, readable: false })
      release()
      await pending
      expect(await pathState(resolve(output, 'traces', 'P0-added-trace.json'))).toEqual({ linked: true, readable: true })
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('never exposes a dangling removed trace while a legacy-migrated rerun waits after the pointer switch', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-trace-remove-gate-'))
    try {
      const base = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const legacy = withAdditionalTrace(base, 'P0-removed-trace')
      await seedLegacyArtifacts(output, legacy)
      await writeEvaluationArtifacts(output, legacy)
      let entered = false
      let release
      const gate = new Promise(resolveGate => { release = resolveGate })

      const pending = writeEvaluationArtifacts(output, base, {
        afterPointerSwitch: async () => { entered = true; await gate },
      })
      await vi.waitUntil(() => entered, { timeout: 500 })
      expect(await pathState(resolve(output, 'traces', 'P0-status-single.json'))).toEqual({ linked: true, readable: true })
      expect(await pathState(resolve(output, 'traces', 'P0-removed-trace.json'))).toEqual({ linked: false, readable: false })
      release()
      await pending
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('maps a traversal-shaped canonical case ID to one confined deterministic trace name', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-trace-path-'))
    const escaped = resolve(output, '..', `${basename(output)}-escaped-by-trace.json`)
    try {
      const caseId = `../../../${basename(output)}-escaped-by-trace`
      const result = await runOfflineCase(corpusRoot, 'phase0', { ...guardedDefinition(), case_id: caseId })

      await writeEvaluationArtifacts(output, result)

      const names = await readdir(resolve(output, 'traces'))
      expect(names).toEqual([expect.stringMatching(/^case-[a-f0-9]{64}\.json$/)])
      expect(JSON.parse(await readFile(resolve(output, 'traces', names[0]), 'utf8'))).toEqual(expect.any(Object))
      expect(JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8')).suites[0].cases[0].case_id).toBe(caseId)
      await expect(access(escaped)).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      await rm(output, { recursive: true, force: true })
      await rm(escaped, { force: true })
    }
  })

  it.each([
    ['files', '../escape.json'],
    ['files', '/absolute.json'],
    ['files', 'nested/name.json'],
    ['files', 'nested\\name.json'],
    ['files', '.'],
    ['files', '..'],
    ['files', 'traces'],
    ['files', 'artifacts'],
    ['traces', '../escape.json'],
    ['traces', '/absolute.json'],
    ['traces', 'nested/name.json'],
    ['traces', 'nested\\name.json'],
  ])('rejects an unsafe %s map key %s before staging', async (map, name) => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-map-policy-'))
    try {
      const input = {
        outputDir: output,
        files: map === 'files' ? { [name]: 'unsafe' } : { 'result.json': '{}' },
        traces: map === 'traces' ? { [name]: 'unsafe' } : {},
      }
      await expect(publishEvaluationArtifacts(input)).rejects.toThrow(/unsafe|reserved/i)
      expect(await readdir(output)).toEqual([])
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })

  it('rejects colliding trace artifact names instead of overwriting one case trace', async () => {
    const output = await mkdtemp(resolve(tmpdir(), 'knowledge-corpus-trace-collision-'))
    try {
      const result = await runOfflineCase(corpusRoot, 'phase0', guardedDefinition())
      const [testCase] = result.suites[0].cases
      const duplicate = {
        ...result,
        suites: [{ ...result.suites[0], cases: [testCase, { ...testCase, trace: { duplicate: true } }] }],
      }

      await expect(writeEvaluationArtifacts(output, duplicate)).rejects.toThrow(/trace artifact collision/i)
      expect(await readdir(output)).toEqual([])
    } finally {
      await rm(output, { recursive: true, force: true })
    }
  })
})
