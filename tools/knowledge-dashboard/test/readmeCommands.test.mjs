import { access, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const readmePath = resolve(repoRoot, 'tools', 'knowledge-dashboard', 'README.md')

describe('knowledge dashboard operator README', () => {
  it('documents the runnable commands and every required operating boundary', async () => {
    const text = await readFile(readmePath, 'utf8')
    for (const token of [
      'bash skills/strategy-knowledge/scripts/run.sh dashboard',
      'bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08',
      'Run evaluation', 'optional', 'S1', 'S5', '4/2/2', 'XMind',
      'source-hierarchy.json', 'coverage-obligations.json', 'glossary',
      'approve', 'reject', 'not publish', 'Journey', '<mainRoot>/output',
      'result.json', 'result-digest.txt', 'eval-report.md', 'eval-report.html',
    ]) expect(text, `README missing ${token}`).toContain(token)
  })

  it('does not hard-code a user checkout and links only to existing local docs', async () => {
    const text = await readFile(readmePath, 'utf8')
    expect(text).not.toContain('/Users/xuyin')
    const targets = [...text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)]
      .map(([, target]) => target.split('#')[0])
      .filter(target => target && !/^[a-z]+:/i.test(target) && !target.startsWith('#'))
    await Promise.all(targets.map(target => expect(access(resolve(repoRoot, 'tools', 'knowledge-dashboard', target))).resolves.toBeUndefined()))
  })
})
