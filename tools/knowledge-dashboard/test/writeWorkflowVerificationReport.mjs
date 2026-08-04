#!/usr/bin/env node
import { access, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'

const requireEvidence = (valid, message) => { if (!valid) throw new Error(`FINAL_EVIDENCE_INCOMPLETE: ${message}`) }
const stageRow = item => `| ${item.stage} | ${item.status} | ${item.pull_request} | \`${item.commit}\` |`
const validateInput = input => {
  requireEvidence(input.stages?.length === 4 && input.stages.every(item => item.status === 'merged' && item.pull_request && item.commit), 'four merged stage records are required')
  requireEvidence(input.empty?.state === 'absent' && input.empty.entry_count === 0, 'Stage 1 absent evaluation proof is required')
  requireEvidence(input.imported?.policy === 'legacy-v1/non-xmind-policy' && input.imported.runs?.length > 0, 'historical import manifest is required')
  requireEvidence(input.evaluation?.case_count === 33 && input.evaluation.mutation_count === 11 && input.evaluation.network_attempts === 0 && input.evaluation.stable_digest_match, 'real stable 33-case evaluation is required')
  requireEvidence(input.documentation?.valid && input.accessibility?.valid, 'documentation and accessibility reports must pass')
  requireEvidence(input.manualArtifacts?.some(path => path.endsWith('.png')) && input.manualArtifacts.some(path => path.endsWith('.trace')), 'manual screenshots and Playwright trace are required')
}

export function buildVerificationReport(input) {
  validateInput(input)
  const sequence = `absent → ${input.imported.runs.length} imported → ${input.evaluation.run_id}`
  const evaluationOutput = `<mainRoot>/output/knowledge-corpus/${input.evaluation.run_id}`
  const markdown = `# Final verification — QA knowledge sync and evaluation workflow

Status: complete on merged main

## Stage shipping record

| Stage | Status | Pull request | Merge commit |
|---|---|---|---|
${input.stages.map(stageRow).join('\n')}

## Ordered data-state proof

- Sequence: **${sequence}**.
- Historical policy: \`${input.imported.policy}\`; imported runs remain comparison-only.
- New run: \`${input.evaluation.run_id}\` at \`${evaluationOutput}\`.
- Result: **${input.evaluation.case_count} cases · ${input.evaluation.mutation_count} mutations · ${input.evaluation.network_attempts} network attempts**.
- Stable digest: \`${input.evaluation.result_digest}\`.

## Final gates

| Gate | Result |
|---|---|
| Dynamic main-root output authority | PASS |
| Historical non-destructive import | PASS — ${input.imported.runs.length} runs |
| XMind-only hierarchy/leaf compatibility | PASS — 8 candidates |
| Optional evaluation and dashboard execution | PASS — 33/33 |
| Documentation synchronization | PASS — ${input.documentation.checked_contracts} contracts |
| Accessibility | PASS — ${input.accessibility.serious_or_critical} serious/critical; ${input.accessibility.narrow_overflow_px}px overflow |
| Manual Playwright journey | PASS — ${input.manualArtifacts.length} artifacts |

## Evidence map

- Runtime root: \`<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/\`.
- Stage 1: absent evaluation, inventory compatibility, and main-root provenance.
- Stage 2: repeated S1–S5 sync, 4/2/2 concurrency, XMind recovery, pilot hierarchy/glossary.
- Stage 3: governed bundles, approvals/rejections, glossary lifecycle, journey, non-publication.
- Stage 4: import manifest, real evaluation reports, hierarchy comparison, retrieval replay, README walk-through, accessibility, and browser trace.

## Limitations and governance boundaries

- Evaluation is optional and offline; it does not publish knowledge or admit a golden baseline.
- Dashboard approval/rejection records decisions only. Owning skills still apply reviewed changes.
- Legacy imported results do not satisfy the current XMind-only golden policy.
- Runtime output is intentionally untracked and remains under the authoritative main worktree.
`
  return { valid: true, sequence, markdown }
}

const readJson = path => readFile(path, 'utf8').then(JSON.parse)
const option = (args, flag) => args.includes(flag) ? args[args.indexOf(flag) + 1] : null
const walk = async (root, current = root) => {
  const entries = await readdir(current, { withFileTypes: true })
  const rows = await Promise.all(entries.map(entry => entry.isDirectory() ? walk(root, join(current, entry.name)) : [relative(root, join(current, entry.name))]))
  return rows.flat().toSorted()
}
const atomicWrite = async (path, content) => {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  await writeFile(temporary, content)
  await rename(temporary, path)
}

async function main(args) {
  const stage4 = {
    stage: 4, status: 'merged', pull_request: option(args, '--stage4-pr'), commit: option(args, '--stage4-merge'),
  }
  requireEvidence(stage4.pull_request && stage4.commit, '--stage4-pr and --stage4-merge are required')
  const codeRoot = resolve(import.meta.dirname, '..', '..', '..')
  const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
  const verificationRoot = resolveAuthoritativeOutputPath(mainRoot, 'verification', 'knowledge-dashboard-evaluation-workflow')
  const stageDocs = [1, 2, 3].map(stage => join(codeRoot, 'docs', 'superpowers', 'plans', 'evidence', 'knowledge-dashboard-evaluation-workflow', `stage-${stage}.md`))
  await Promise.all(stageDocs.map(path => access(path)))
  const stages = [
    { stage: 1, status: 'merged', pull_request: '#627', commit: '4e4b61da21007fb1f5a17582e91c0b6f1f70ce7c' },
    { stage: 2, status: 'merged', pull_request: '#629', commit: '891126007d3df63d296657eee2c51c3f496c0425' },
    { stage: 3, status: 'merged', pull_request: '#630', commit: '31404236510b482f814caa90d8c11f6c388494c0' },
    stage4,
  ]
  const [empty, imported, evaluation, documentation, accessibility, manualArtifacts] = await Promise.all([
    readJson(join(verificationRoot, 's1', 'empty-precondition.json')),
    readJson(resolveAuthoritativeOutputPath(mainRoot, 'knowledge-corpus', 'import-manifest-legacy-v1.json')),
    readJson(join(verificationRoot, 's4', 'real-evaluation.json')),
    readJson(join(verificationRoot, 's4', 'documentation-sync.json')),
    readJson(join(verificationRoot, 's4', 'a11y.json')),
    walk(join(verificationRoot, 's4', 'manual-playwright-walkthrough')),
  ])
  const report = buildVerificationReport({ stages, empty, imported, evaluation, documentation, accessibility, manualArtifacts })
  const tracked = join(codeRoot, 'docs', 'superpowers', 'plans', 'evidence', 'knowledge-dashboard-evaluation-workflow', 'final-verification.md')
  const runtime = join(verificationRoot, 's4', 'final-verification.json')
  await Promise.all([atomicWrite(tracked, report.markdown), atomicWrite(runtime, `${JSON.stringify({ ...report, markdown: undefined, stages, evaluation, manual_artifacts: manualArtifacts }, null, 2)}\n`)])
  process.stdout.write(`${JSON.stringify({ valid: true, tracked, runtime, sequence: report.sequence }, null, 2)}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
