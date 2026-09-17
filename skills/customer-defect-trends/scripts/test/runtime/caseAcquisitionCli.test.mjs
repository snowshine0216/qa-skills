import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { main, parseArgs, usage } from '../../cli.mjs'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import { HASH_REF, customer, seedCampaign } from '../http/fixtures/origins.mjs'
import { PRODUCTION_CASE_ACQUISITION_BUDGET } from '../../lib/runtime/caseAcquisitionBudget.mjs'
import { runCaseEvidenceAcquisition } from '../../lib/runtime/acquireCaseEvidence.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-s32-cli-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('acquire-case-evidence CLI', () => {
  it('CLI dry run emits bounded manifest and never publishes or calls providers', async () => {
    expect(usage()).toMatch(/acquire-case-evidence/)
    expect(parseArgs([
      'acquire-case-evidence', '--keys', 'TEST-0001,TEST-0002', '--budget-file', '/tmp/budget.json', '--dry-run',
    ])).toMatchObject({
      verb: 'acquire-case-evidence',
      keys: 'TEST-0001,TEST-0002',
      budgetFile: '/tmp/budget.json',
      publish: false,
    })
    expect(parseArgs([
      'migrate-release', '--release', '25.12', '--dry-run',
    ]).publish).toBe(false)
    expect(parseArgs([
      'migrate-release', '--release', '25.12', '--publish',
    ]).publish).toBe(true)
    const outputRoot = tempRoot()
    await seedCampaign(outputRoot, { records: [customer('TEST-0001')] })
    await appendLineageEdge(outputRoot, {
      key: 'TEST-0001',
      source: { kind: 'defect', id: 'SRC-1000', release: '25.08' },
      decision: 'accepted',
      evidenceRefs: [HASH_REF],
    })
    const budgetPath = join(outputRoot, 'budget.json')
    writeFileSync(budgetPath, `${JSON.stringify({
      ...PRODUCTION_CASE_ACQUISITION_BUDGET,
      pilotKeys: ['TEST-0001'],
    }, null, 2)}\n`)
    const currentBefore = readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')
    const jiraJournal = []
    const githubJournal = []
    const logs = []
    const code = await main(
      [
        'acquire-case-evidence',
        '--output-dir', outputRoot,
        '--keys', 'TEST-0001',
        '--budget-file', budgetPath,
        '--dry-run',
      ],
      {
        stdout: (text) => logs.push(text),
        runtime: {
          runId: 'run-dry',
          now: () => Date.parse('2026-09-14T00:00:00.000Z'),
          adapters: {
            jira: {
              getIssue: async () => { jiraJournal.push('getIssue'); throw new Error('no live jira') },
              request: async () => { jiraJournal.push('request'); throw new Error('no live jira') },
              getIssueComments: async () => { jiraJournal.push('getIssueComments'); throw new Error('no') },
            },
            githubExec: async () => { githubJournal.push('gh'); throw new Error('no live github') },
            sourceManifest: { host: 'github.example.com', owner: 'mstr-kiai', repo: 'web-dossier' },
          },
        },
      },
    )
    expect(code).toBe(0)
    expect(jiraJournal).toEqual([])
    expect(githubJournal).toEqual([])
    expect(readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')).toBe(currentBefore)
    const manifestPath = join(outputRoot, 'runs', 'run-dry', 'evidence-acquisition', 'manifest.json')
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.runId).toBe('run-dry')
    expect(manifest.keys).toEqual(['TEST-0001'])
    expect(manifest.budget.requestCeiling).toBe(90)
    expect(manifest.repositories).toEqual(expect.arrayContaining([
      expect.objectContaining({ owner: 'mstr-kiai', repo: 'web-dossier' }),
    ]))
    expect(existsSync(join(outputRoot, 'snapshots', JSON.parse(currentBefore).snapshotId, 'evidence', 'cases', 'TEST-0001', 'current.json'))).toBe(false)
    expect(logs.join('')).toMatch(/run-dry|manifest/)
    expect(typeof runCaseEvidenceAcquisition).toBe('function')
  })
})
