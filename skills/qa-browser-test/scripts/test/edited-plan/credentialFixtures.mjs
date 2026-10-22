import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const scenarioId = 'case-safe'
export const check = 'Library is visible.'
export async function credentialRun(credentials, { title = 'Open Library', setup = 'Open Library.', checks = [check] } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'edited-credential-'))
  const credentialsFile = join(runDir, '.credentials.env')
  await writeFile(credentialsFile, `QA_LANE_1_USER=test-user\n${credentials}\n`)
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-probe' }))
  await mkdir(join(runDir, 'test_progress/shards'), { recursive: true })
  const source = `### ${scenarioId} — ${title}\n**Setup:**\n1. [ ] ${setup}\n**Checks:**\n${checks.map((text) => `- [ ] ${text}`).join('\n')}\n`
  await writeFile(join(runDir, 'test_progress/shards/source.md'), source)
  return { input: { runDir, shard: 'source.md', credentialsFile, sessionOwnerDir: runDir }, source }
}
export async function readPrepared(prepared, runDir) {
  const manifest = JSON.parse(await readFile(prepared.manifestPath, 'utf8'))
  return { manifest, snapshot: await readFile(manifest.source_snapshot, 'utf8'),
    ledger: JSON.parse(await readFile(join(runDir, 'edited-plan/ledger.json'), 'utf8')) }
}
export async function writeResult(prepared, { step = check, observed = 'Library is visible.', ...extra } = {}) {
  const result = { scenario_id: scenarioId, execution_mode: 'edited_plan', status: 'pass',
    verification: [{ step, expected: check, observed, status: 'pass', evidence: ['Library is visible.'], screenshots: [] }], ...extra }
  await writeFile(prepared.request.dispatch.args.output_file, JSON.stringify(result))
  return result
}
export async function persistedArtifacts(runDir) {
  const readTree = async (directory) => {
    const entries = await readdir(directory, { withFileTypes: true })
    const rows = await Promise.all(entries.map(async (entry) => {
      const path = join(directory, entry.name)
      return entry.isDirectory() ? readTree(path) : readFile(path, 'utf8')
    }))
    return rows.flat().join('\n')
  }
  return `${await readTree(join(runDir, 'edited-plan'))}\n${await readTree(join(runDir, 'scenarios'))}`
}
