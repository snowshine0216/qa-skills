// T13-07 R5 (b): the in-process injector does not support the rca source. An RCA is compiled one collected
// revision at a time, so injectKnowledge refuses rca and names the explicit path instead of compiling
// raw/rca/<KEY>, which holds no RCA text. Synthetic keys and names only.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { injectKnowledge } from '../../lib/compile/knowledgeInjector.mjs'

const KEY = 'QAC-90001'
const META = { issueKey: KEY, jiraCommentId: '1000001', approvalRef: 'rca-bot-chat:msg-0001', approvedAt: '2026-10-20T10:00:00+08:00' }
let root, outputDir, knowledgeDir, rawDir
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'injector-rca-'))
  outputDir = join(root, 'output')
  knowledgeDir = join(root, 'kb')
  rawDir = join(knowledgeDir, 'raw')
  // A collectable, approved RCA: without the refusal the injector would collect and compile it.
  const runDir = join(outputDir, 'rca', KEY)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'rca.md'), `# RCA ${KEY}\n\nA stale cache key at Synthetic Customer Co.\n`)
  writeFileSync(join(runDir, 'meta.json'), JSON.stringify(META))
  mkdirSync(knowledgeDir, { recursive: true })
  writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ entries: [] }))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('refuses the rca source, names collect --run <KEY> then compile --run <KEY>/<commentId>, and writes nothing', async () => {
  const result = await injectKnowledge('rca', KEY, undefined, { outputDir, knowledgeDir, rawDir })
  expect(result).toEqual({ compiled: false, reason: 'rca-needs-explicit-path',
    error: `injectKnowledge does not compile rca; run collect --source rca --run ${KEY}, ` +
      `then compile --source rca --run ${KEY}/<commentId>` })
  expect(existsSync(rawDir)).toBe(false)
  expect(readdirSync(knowledgeDir)).toEqual(['_catalog.json'])
})

it('refuses rca before collecting, whatever collect would return', async () => {
  let collectCalls = 0
  const collectFn = async () => { collectCalls += 1; return { collected: ['x'], warnings: [] } }
  const result = await injectKnowledge('rca', KEY, undefined, { outputDir, knowledgeDir, rawDir, collectFn })
  expect(result).toMatchObject({ compiled: false, reason: 'rca-needs-explicit-path' })
  expect(collectCalls).toBe(0)
})
