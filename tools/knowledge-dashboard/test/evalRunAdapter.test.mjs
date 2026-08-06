import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createCliEvaluationAdapter } from '../lib/evalRunAdapter.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('offline evaluation adapter', () => {
  it('runs only the allowlisted suite, forces offline mode, confines output, and bounds logs', async () => {
    const root = mkdtempSync(join(tmpdir(), 'eval-adapter-'))
    roots.push(root)
    const runner = join(root, 'runner.mjs')
    writeFileSync(runner, `
      import { mkdirSync, writeFileSync } from 'node:fs';
      const value = flag => process.argv[process.argv.indexOf(flag) + 1];
      const output = value('--output'); mkdirSync(output, { recursive: true });
      writeFileSync(output + '/observed.json', JSON.stringify({ args: process.argv.slice(2), env: process.env.KNOWLEDGE_EVAL_OFFLINE }));
      process.stdout.write('x'.repeat(400000));
    `)
    const runDir = join(root, 'evaluation', 'eval-retrieval-all-fixed')
    const updates = []
    const adapter = createCliEvaluationAdapter({ codeRoot: root, evaluationRoot: join(root, 'evaluation'), runnerPath: runner })
    const result = await adapter({ suite: 'retrieval-all', run_id: 'eval-retrieval-all-fixed', runDir, update: patch => updates.push(patch) })

    const observed = JSON.parse(readFileSync(join(runDir, 'observed.json'), 'utf8'))
    expect(observed).toEqual({ args: ['--suite', 'retrieval-all', '--offline', '--output', runDir], env: '1' })
    expect(result.logs.stdout.length).toBeLessThanOrEqual(256 * 1024)
    expect(result.logs.truncated).toBe(true)
    expect(updates.at(-1)).toMatchObject({ phase: 'artifacts', percent: 90 })
    await expect(adapter({ suite: '../bad', run_id: 'eval-bad', runDir: join(root, 'outside'), update: () => {} })).rejects.toThrow(/suite|confined/i)
    await expect(adapter({ suite: 'golden', run_id: 'eval-golden', runDir: join(root, 'evaluation', 'eval-golden'), update: () => {} })).rejects.toThrow(/suite/i)
    await expect(adapter({ suite: 'all', run_id: 'eval-all', runDir: join(root, 'evaluation', 'eval-all'), update: () => {} })).rejects.toThrow(/suite/i)
  })
})
