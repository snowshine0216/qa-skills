import { expect, test } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
const QUERY = 'labels in (ai-discovered, ai-filed, ai-assisted, ai-fix-confirmation, ai-escaped) AND created >= "2026-10-18 12:00" AND created < "2026-10-25 14:00" ORDER BY created ASC'
test('offline real CLI leaves copied canonical facts, answers, batches, current pointers and packages byte-identical', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-safety-')))
  try {
    const fixture = join(root, 'copied-store')
    const protectedFiles = ['documents/keys.json', 'documents/facts.json', 'documents/answers.json', 'documents/batches.json',
      'history/events.jsonl', 'latest.json', 'original/report.json', 'original/index.html', 'original/reports.zip']
    for (const path of protectedFiles) { mkdirSync(join(fixture, path, '..'), { recursive: true }); writeFileSync(join(fixture, path), `protected-${path}`) }
    const hashes = () => protectedFiles.map(path => digestBytes(readFileSync(join(fixture, path))))
    const before = hashes()
    const inputPath = join(root, 'input.json'), packagePath = join(root, 'source.json')
    writeFileSync(inputPath, JSON.stringify({ captureId: 'safe', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
      actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'ai-labels' }] }))
    writeFileSync(packagePath, JSON.stringify({ schema: 'qa-progress-source-package/v1', search: [{ jql: QUERY,
      pages: [{ token: null, response: { issues: [] } }] }] }))
    const args = ['skills/qa-progress/scripts/run.mjs', 'capture-history', '--input', inputPath, '--fixture-root', fixture, '--source-package', packagePath]
    const first = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(first.status).toBe(0)
    const second = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(second.status).toBe(0)
    expect(JSON.parse(second.stdout)).toEqual(JSON.parse(first.stdout))
    expect(hashes()).toEqual(before)
    expect(readFileSync(packagePath, 'utf8')).toContain(QUERY.replaceAll('"', '\\"'))
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 2 * NODE_TIMEOUT_MS + 5000)
