import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { createDashboardRoots } from '../lib/dashboardRoots.mjs'
import { startServer } from '../server.mjs'

const isWithin = (root, candidate) => {
  const offset = relative(root, candidate)
  return !offset.startsWith('..') && !offset.startsWith('/')
}

export function verifyRootBoundary({ mainRoot, codeRoot }) {
  const roots = createDashboardRoots({ mainRoot, codeRoot })
  const mutable = [roots.outputRoot, roots.syncRoot, roots.evaluationRoot, roots.stateRoot, roots.verificationRoot]
  const forbiddenRoot = join(codeRoot, 'output')
  const forbidden = mutable.filter(path => isWithin(forbiddenRoot, path))
  const outsideMain = mutable.filter(path => !isWithin(roots.outputRoot, path))
  return {
    schema_version: 1,
    valid: forbidden.length === 0 && outsideMain.length === 0,
    linked_worktree: mainRoot !== codeRoot,
    code_root: codeRoot,
    main_root: mainRoot,
    mutable_paths: mutable,
    forbidden_worktree_output_paths: forbidden,
    outside_main_output_paths: outsideMain,
  }
}

async function main() {
  const codeRoot = fileURLToPath(new URL('../../..', import.meta.url))
  const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
  const boundary = verifyRootBoundary({ mainRoot, codeRoot })
  if (!boundary.valid || !boundary.linked_worktree) throw new Error('Linked-worktree main-output boundary verification failed')
  const server = await startServer({ port: 0, syncMode: 'fixture' })
  let summary
  try {
    summary = await fetch(`http://127.0.0.1:${server.address().port}/api/summary`).then(response => response.json())
  } finally {
    await new Promise(resolveClose => server.close(resolveClose))
  }
  const result = { ...boundary, checked_at: new Date().toISOString(), api_roots: summary.roots, evaluation_state: summary.evaluation_state }
  const evidencePath = resolveAuthoritativeOutputPath(mainRoot, 'verification', 'knowledge-dashboard-evaluation-workflow', 's1', 'worktree-boundary.json')
  await mkdir(dirname(evidencePath), { recursive: true })
  await writeFile(evidencePath, `${JSON.stringify(result, null, 2)}\n`)
  console.log(JSON.stringify({ ...result, evidence: evidencePath }, null, 2))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => { console.error(error.message); process.exitCode = 1 })
}
