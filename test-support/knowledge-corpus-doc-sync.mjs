#!/usr/bin/env node
import { access, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainWorktreeRoot } from '../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../lib/output.mjs'
import { atomicWriteJson } from '../skills/strategy-knowledge/scripts/lib/confluence-sync/writeCoordinator.mjs'

const CONTRACTS = [
  ['skills/strategy-knowledge/scripts/run.sh', 'evaluate-corpus'],
  ['skills/strategy-knowledge/scripts/lib/config/cmd-sync-confluence.mjs', '--report <json>'],
  ['skills/strategy-knowledge/scripts/lib/config/cmd-sync-confluence.mjs', '--retry-failed <run-id>'],
  ['skills/strategy-knowledge/SKILL.md', 'evaluate-corpus --offline'],
  ['skills/strategy-knowledge/SKILL.md', 'references/sync-operations.md'],
  ['skills/strategy-knowledge/SKILL.md', 'references/review-and-promotion.md'],
  ['skills/strategy-knowledge/SKILL.md', 'tools/knowledge-dashboard/README.md'],
  ['skills/qa-plan-orchestrator/SKILL.md', 'P0-document-object'],
  ['skills/qa-plan-orchestrator/SKILL.md', 'knowledge-corpus'],
  ['skills/qa-plan-orchestrator/SKILL.md', 'source-hierarchy.json'],
  ['tools/knowledge-dashboard/README.md', '<mainRoot>/output'],
  ['tools/knowledge-dashboard/README.md', 'Run evaluation'],
  ['tools/knowledge-dashboard/README.md', 'legacy-v1/non-xmind-policy'],
  ['skills/qa-plan-gap-miner/SKILL.md', 'digest-bound'],
  ['skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/README.md', 'baseline-governance.md'],
  ['docs/2026-08-03-confluence-knowledge-corpus/documentation-sync-matrix.md', 'verify-snapshot.mjs'],
  ['docs/2026-08-03-confluence-knowledge-corpus/release-26.08-inventory.md', 'P0-document-object'],
]

const DOCUMENTS = [...new Set(CONTRACTS.map(([path]) => path))]
const localTargets = text => [...text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)]
  .map(([, target]) => target.replace(/^<|>$/g, '').split('#')[0])
  .filter(target => target && !/^[a-z]+:/i.test(target) && !target.startsWith('#'))

const exists = async path => access(path).then(() => true, () => false)

export async function verifyDocumentation(repoRoot) {
  const contents = new Map(await Promise.all(DOCUMENTS.map(async path => [path, await readFile(resolve(repoRoot, path), 'utf8').catch(() => '')])))
  const contractErrors = CONTRACTS.filter(([path, token]) => !contents.get(path)?.includes(token)).map(([path, token]) => `${path}: missing ${token}`)
  const linkChecks = (await Promise.all([...contents].flatMap(([path, text]) => localTargets(text).map(async target => ({
    source: path, target, valid: await exists(resolve(repoRoot, dirname(path), target)),
  }))))).filter(({ valid }) => !valid)
  const errors = [...contractErrors, ...linkChecks.map(({ source, target }) => `${source}: broken link ${target}`)]
  return { valid: errors.length === 0, checked_contracts: CONTRACTS.length, checked_documents: DOCUMENTS.length, broken_links: linkChecks, errors }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const result = await verifyDocumentation(repoRoot)
  const args = process.argv.slice(2)
  if (args.includes('--report')) await atomicWriteJson(resolve(repoRoot, args[args.indexOf('--report') + 1]), result)
  if (args.includes('--report-main-output')) {
    const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
    const relativePath = args[args.indexOf('--report-main-output') + 1]
    await atomicWriteJson(resolveAuthoritativeOutputPath(mainRoot, 'verification', relativePath), result)
  }
  console.log(JSON.stringify(result, null, 2))
  if (!result.valid) process.exitCode = 3
}
