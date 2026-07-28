// I/O: read every durable run record under a main root.
//
// The durable tier is `<main-root>/runs/<skill>/<feature>/<run-id>.json`, and
// layout.mjs says why it is a sibling of output/ rather than a file inside it:
// it has to survive `output/` being cleaned up and a worktree being deleted.
// That is exactly the property a CROSS-RUN workbook needs — it reports on runs
// whose run directories may be long gone.
//
// A record that cannot be read or parsed is SKIPPED, not partially admitted. The
// row builder makes the same choice for a record with no run identity, and for
// the same reason: a half-present run reads as a run that did less than it did,
// which is worse than one that is simply absent.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { durableRunsRootFor } from '../layout.mjs'

function listDirs(path) {
  try {
    return readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  } catch {
    return []
  }
}

function listRecordFiles(path) {
  try {
    return readdirSync(path).filter((name) => name.endsWith('.json')).sort()
  } catch {
    return []
  }
}

function readRecord(path) {
  try {
    if (!statSync(path).isFile()) return null
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * I/O: every durable record under `mainRoot`, optionally narrowed.
 *
 * Enumerated by DIRECTORY LISTING and never through a `latest` pointer: that
 * pointer is written only on finalize, so following it would drop every
 * mid-flight and abandoned run — and making those visible is the point.
 *
 * Both skills are read by default. Naming them would mean this module needed
 * updating whenever a third skill adopted the layer, and the failure would be
 * quiet: a workbook missing a whole skill still opens.
 */
export function readDurableRecords({ mainRoot, skill = null, feature = null } = {}) {
  const root = durableRunsRootFor(mainRoot)
  const skills = skill ? [skill] : listDirs(root)

  return skills.flatMap((skillName) => {
    const skillRoot = join(root, skillName)
    const features = feature ? [feature] : listDirs(skillRoot)
    return features.flatMap((featureName) => {
      const featureRoot = join(skillRoot, featureName)
      return listRecordFiles(featureRoot)
        .map((name) => readRecord(join(featureRoot, name)))
        .filter((record) => record !== null)
    })
  })
}
