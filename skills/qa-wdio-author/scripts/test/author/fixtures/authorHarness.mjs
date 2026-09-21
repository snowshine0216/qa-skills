import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { readJson, writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import {
  reuseEvidenceDigest,
  reuseEvidencePath,
} from '../../../../../../lib/wdio/reuse/readReuseEvidence.mjs'
import { reusePreeditPath } from '../../../../../../lib/wdio/reuse/reuseAuthorization.mjs'
import { driveAuthor } from '../../../lib/author/driveAuthor.mjs'
import { contractDigest, contractPath } from '../../../lib/contract/paths.mjs'
import { defaultTask } from '../../../lib/pipeline/runState.mjs'

export const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'

export function envFor(fixture) {
  return Object.freeze({
    VITEST: 'true',
    WEB_DOSSIER_ROOT: fixture.originRoot,
    QA_WDIO_WORKTREE: fixture.worktreePath,
  })
}

function listFiles(dir, prefix) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = `${prefix}/${entry.name}`
    return entry.isDirectory() ? listFiles(join(dir, entry.name), rel) : [rel]
  })
}

export function listWdioFiles(worktreePath) {
  return listFiles(join(worktreePath, 'tests/wdio'), 'tests/wdio')
}

export function isTempCheckout(path) {
  return path !== LIVE_WEB_DOSSIER && !String(path).startsWith(`${LIVE_WEB_DOSSIER}/`)
}

export const passingPolicy = async () => ({
  ok: true,
  errors: [],
  architecture: { ok: true, issues: [], files: [], sourceMode: 'worktree' },
  hook: { ok: true, errors: [] },
  reuse: { ok: true, errors: [] },
})

export async function seedAuthorApproval({ fixture, runDir, contract, withReceipt = false }) {
  const evidence = {
    version: 'wdio-page-object-reuse/v1',
    sourceRevision: execFileSync(
      'git', ['rev-parse', 'HEAD'], { cwd: fixture.originRoot, encoding: 'utf8' },
    ).trim(),
    newPageObjectFiles: [],
    operations: [],
  }
  await writeJsonAtomic(join(runDir, 'context', 'source_inventory.json'), {
    checkout_root: fixture.originRoot,
    wdio_paths: [],
  })
  await writeJsonAtomic(reuseEvidencePath(runDir), evidence)
  const digest = contractDigest(contract)
  const reuseDigest = reuseEvidenceDigest(evidence)
  if (withReceipt) {
    await writeJsonAtomic(reusePreeditPath(runDir), {
      version: 'wdio-reuse-preedit/v1',
      source_revision: evidence.sourceRevision,
      contract_digest: digest,
      reuse_digest: reuseDigest,
      owner_paths: [],
      verified_at: '2026-09-21T00:00:00.000Z',
    })
  }
  return {
    plan_digest: digest,
    plan_reuse_digest: reuseDigest,
    plan_approval: {
      approved: true,
      digest,
      reuse_digest: reuseDigest,
      approved_at: '2026-09-21T00:00:00.000Z',
    },
  }
}

export function makeAuthorRun({ fixture, runDir, feature, runId }) {
  let task = defaultTask(feature, {}, { runId })
  let prepared = false
  const save = async (next) => {
    task = next
  }
  return {
    get task() { return task },
    save,
    drive: async (current = task) => {
      if (!prepared) {
        const contract = await readJson(contractPath(runDir), null)
        const approval = await seedAuthorApproval({
          fixture, runDir, contract, withReceipt: true,
        })
        task = { ...task, ...approval }
        prepared = true
      }
      return driveAuthor({
        runDir,
        runId,
        parsed: { feature },
        task: {
          ...current,
          plan_digest: task.plan_digest,
          plan_reuse_digest: task.plan_reuse_digest,
          plan_approval: task.plan_approval,
        },
        save,
        env: envFor(fixture),
        policyFn: passingPolicy,
      })
    },
  }
}
