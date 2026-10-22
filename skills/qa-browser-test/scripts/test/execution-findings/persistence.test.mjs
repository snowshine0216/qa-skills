import { afterEach, expect, it } from 'vitest'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { finding } from '../run-reporting/fixtures/executionFindings.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
it('keeps findings private across replacement and cleans temporary capture bytes after publication fails', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-private-findings-'))
  roots.push(runDir)
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'report-run' }))
  const captured = await captureExecutionFinding({ runDir, secrets: [], finding: finding() })
  const paths = [captured.record_path, captured.record_path.replace(/\.md$/, '.json'),
    'execution-findings/index.md', 'execution-findings/index.json']
  for (const path of paths) {
    expect((await stat(join(runDir, path))).mode & 0o777).toBe(0o600)
    await chmod(join(runDir, path), 0o644)
  }
  await captureExecutionFinding({ runDir, secrets: [], finding: finding({ record_id: captured.record_id,
    observation_id: 'retry', observation: 'Save timed out again.' }) })
  for (const path of paths) expect((await stat(join(runDir, path))).mode & 0o777).toBe(0o600)
  const indexPath = join(runDir, 'execution-findings/index.md')
  await rm(indexPath)
  await mkdir(indexPath)
  await writeFile(join(indexPath, 'keep.txt'), 'Existing index bytes.')
  await expect(captureExecutionFinding({ runDir, secrets: [], onFailure: () => {},
    finding: finding({ record_id: captured.record_id, observation_id: 'index-failed', observation: 'Index repair required.' }) }))
    .rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  expect(await readFile(join(indexPath, 'keep.txt'), 'utf8')).toBe('Existing index bytes.')
  const entries = await readdir(join(runDir, 'execution-findings'), { recursive: true })
  expect(entries.filter((name) => name.endsWith('.tmp'))).toEqual([])
  const record = JSON.parse(await readFile(join(runDir, captured.record_path.replace(/\.md$/, '.json')), 'utf8'))
  expect(record.history.map((row) => row.observation_id)).toContain('index-failed')
})

it.each([
  ['trial$value', '%74rial%24value'], ['trial value', '%74rial+value'],
  ['éclair/试', '%c3%a9%63lair%2f%e8%af%95'],
])('scrubs equivalent single-layer known credentials from public capture JSON and Markdown: %s', async (secret, encoded) => {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-url-credential-'))
  roots.push(runDir)
  const url = `https://qa.example/Library?return=${encoded}&region=East`
  const captured = await captureExecutionFinding({ runDir, secrets: [secret], finding: finding({
    observation_id: 'single-encoding', context: { unit_id: 'case-safe', mode: 'normal', url },
  }) })
  expect(captured.stored).toBe(true)
  const index = readExecutionFindings(runDir)
  const record = index.records.find((item) => item.record_id === captured.record_id)
  expect(record.context.url).toBe('https://qa.example/Library?return=[REDACTED]&region=East')
  const json = await readFile(join(runDir, captured.record_path.replace(/\.md$/, '.json')), 'utf8')
  const markdown = await readFile(join(runDir, captured.record_path), 'utf8')
  for (const content of [json, markdown]) {
    expect(content).not.toContain(encoded)
    expect(content).toContain('region=East')
    expect(content).toContain('sales.author')
  }
})
