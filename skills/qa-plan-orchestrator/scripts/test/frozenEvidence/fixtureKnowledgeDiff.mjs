import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

export async function ensureTrialKnowledgeClone(knowledgeDir) {
  await mkdir(knowledgeDir, { recursive: true })
}

export async function snapshotKnowledge(root) {
  const snapshot = {}
  const visit = async (dir) => {
    for (const name of (await readdir(dir)).sort()) {
      const path = join(dir, name)
      const info = await stat(path)
      if (info.isDirectory()) await visit(path)
      else snapshot[relative(root, path)] = digest(await readFile(path))
    }
  }
  await visit(root)
  return snapshot
}

function changedPaths(before, after) {
  const beforeNames = Object.keys(before)
  const afterNames = Object.keys(after)
  return {
    added: afterNames.filter((name) => !Object.hasOwn(before, name)),
    changed: afterNames.filter((name) => Object.hasOwn(before, name) && before[name] !== after[name]),
    removed: beforeNames.filter((name) => !Object.hasOwn(after, name)),
  }
}

export async function writeTrialKnowledgeDiff({ phase, runDir, before, after }) {
  const changes = changedPaths(before, after)
  const payload = {
    phase,
    scope: 'trial_local',
    ...changes,
    change_count: changes.added.length + changes.changed.length + changes.removed.length,
  }
  await writeFile(
    join(runDir, 'context', `knowledge_diff_${phase}.json`),
    `${JSON.stringify(payload, null, 2)}\n`,
  )
  return payload
}
