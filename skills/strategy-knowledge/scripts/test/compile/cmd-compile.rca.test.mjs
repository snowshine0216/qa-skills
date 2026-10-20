// T13-07 R4 G1=A and review B1: compile takes an RCA revision as --run <KEY>/<commentId>; a bare <KEY>
// for rca is refused instead of emitting a manifest without the RCA text. Synthetic keys and names only.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const CMD = resolve(dirname(fileURLToPath(import.meta.url)), '../../lib/compile/cmd-compile.mjs')
const KEY = 'QAC-90001'
const REVISION = `${KEY}/1000001`
const RCA_TEXT = 'A stale cache key after the 26.10 upgrade at Synthetic Customer Co.'
let root, kb
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cmd-compile-rca-'))
  kb = join(root, 'kb')
  const revisionDir = join(kb, 'raw', 'rca', KEY, '1000001')
  mkdirSync(revisionDir, { recursive: true })
  writeFileSync(join(revisionDir, 'rca.md'), `# RCA ${KEY}\n\n## 2. Root cause\n${RCA_TEXT}\n`)
  writeFileSync(join(revisionDir, 'meta.json'), JSON.stringify({ issueKey: KEY, jiraCommentId: '1000001' }))
  writeFileSync(join(kb, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
const compile = (...args) => spawnSync(process.execPath, [CMD, kb, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

it('emits a manifest whose prompt carries the RCA text of the named revision', () => {
  const result = compile('--source', 'rca', '--run', REVISION)
  expect(result.status).toBe(0)
  const manifestPath = result.stdout.match(/^SPAWN_MANIFEST: (.+)$/m)[1]
  expect(manifestPath).toBe(join(kb, 'raw', 'rca', KEY, '1000001', 'spawn_manifest_compile.json'))
  const prompt = JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0].dispatch.args.task
  expect(prompt).toContain(RCA_TEXT)
  expect(prompt).toContain(`source: rca/${REVISION}`)
})

it('refuses a bare <KEY> for rca with exit 1 and writes no manifest', () => {
  const result = compile('--source', 'rca', '--run', KEY)
  expect(result.status).toBe(1)
  expect(result.stderr).toMatch(/--source rca needs --run <KEY>\/<commentId>/)
  expect(existsSync(join(kb, 'raw', 'rca', KEY, 'spawn_manifest_compile.json'))).toBe(false)
})

it.each([
  ['a zero-padded comment id', ['--source', 'rca', '--run', `${KEY}/01000001`]],
  ['a revision path for another source', ['--source', 'qa-browser-test', '--run', REVISION]],
  ['a revision path with traversal', ['--source', 'rca', '--run', `${KEY}/../1000001`]],
  ['a revision path with a trailing suffix', ['--source', 'rca', '--run', `${REVISION}x`]],
])('rejects %s as an invalid run key (exit 2)', (_name, args) => {
  const result = compile(...args)
  expect(result.status).toBe(2)
  expect(result.stderr).toMatch(/invalid run key/)
})

it('a missing revision dir exits 1 like any missing raw dir', () => {
  const result = compile('--source', 'rca', '--run', `${KEY}/1000002`)
  expect(result.status).toBe(1)
  expect(result.stderr).toMatch(/raw directory not found/)
})

it('with --llm-output, writes the article under a flat slug that names the revision', () => {
  const llmFile = join(root, 'llm_out.md')
  writeFileSync(llmFile, `---\ntitle: Stale cache key\ntype: operational\ntags: [regression]\nsource: rca/${REVISION}\n` +
    'source_files: []\ncreated_at: 2026-10-20T00:00:00Z\nupdated_at: 2026-10-20T00:00:00Z\nstatus: draft\n---\n\n# Stale cache key\n\nbody')
  const result = compile('--source', 'rca', '--run', REVISION, '--llm-output', llmFile)
  expect(result.status).toBe(0)
  expect(existsSync(join(kb, 'operational', `stale-cache-key-${KEY}-1000001.md`))).toBe(true)
})

// QA (T13-07 pre-ship): compile writes spawn_manifest_compile.json and llm_compile_output.md into the revision
// dir, so a second compile must not read an earlier LLM output back in as raw input. For rca only the
// collected rca.md is prompt input; meta.json stays in the revision dir as provenance (Code-Plan 13:12).
// Three compiles, each bounded by NODE_TIMEOUT_MS, plus setup headroom (lib/tests/spawn-timeout-budget).
const THREE_COMPILES_BUDGET_MS = 70000
it('a second compile of the same revision prompts with rca.md only: no earlier LLM output, no meta.json', () => {
  const EARLIER_OUTPUT = 'EARLIER-LLM-OUTPUT-MARKER-5d1c'
  const META_MARKER = 'META-PROVENANCE-MARKER-9e2b'
  writeFileSync(join(kb, 'raw', 'rca', KEY, '1000001', 'meta.json'),
    JSON.stringify({ issueKey: KEY, jiraCommentId: '1000001', approvalRef: `chat:${META_MARKER}`, approvedAt: '2026-10-20T00:00:00+08:00' }))
  const promptOf = result => JSON.parse(readFileSync(result.stdout.match(/^SPAWN_MANIFEST: (.+)$/m)[1], 'utf8')).requests[0].dispatch.args.task
  const first = compile('--source', 'rca', '--run', REVISION)
  expect(first.status).toBe(0)
  // Where compile tells the agent to write its output: the revision dir itself.
  const outputFile = join(kb, 'raw', 'rca', KEY, '1000001', 'llm_compile_output.md')
  expect(readFileSync(join(kb, 'raw', 'rca', KEY, '1000001', 'spawn_manifest_compile.json'), 'utf8')).toContain(outputFile)
  writeFileSync(outputFile, `---\ntitle: Stale cache key\ntype: operational\ntags: [regression]\nsource: rca/${REVISION}\n` +
    `source_files: []\ncreated_at: 2026-10-20T00:00:00Z\nupdated_at: 2026-10-20T00:00:00Z\nstatus: draft\n---\n\n# Stale cache key\n\n${EARLIER_OUTPUT}`)
  expect(compile('--source', 'rca', '--run', REVISION, '--llm-output', outputFile).status).toBe(0)
  const second = compile('--source', 'rca', '--run', REVISION)
  expect(second.status).toBe(0)
  const prompt = promptOf(second)
  expect(prompt).not.toContain(EARLIER_OUTPUT)
  expect(prompt).not.toContain('### File: llm_compile_output.md')
  expect(prompt).toContain(RCA_TEXT)
  expect(prompt).toContain('### File: rca.md')
  expect(prompt).not.toContain(META_MARKER)
  expect(prompt).not.toContain('### File: meta.json')
}, THREE_COMPILES_BUDGET_MS)
