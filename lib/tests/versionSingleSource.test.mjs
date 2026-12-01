// VERSION is the repo's version. The root package.json does not carry a second
// copy of it.
//
// It used to. `package.json` said `0.15.7.0` while `VERSION` said `0.15.68.0` —
// sixty-one releases of drift — because release commits touch `VERSION`,
// `CHANGELOG.md` and `TODOS.md` and nothing else. The manifest therefore
// advertised an older release than the repo had cut, to anyone who opened it.
//
// The fix is DELETION, not a bump, and not a sync test. Two facts that must
// agree is a worse design than one fact:
//
//   - Nothing in this repo reads `package.json.version`. `bin/qa-skills` —
//     the update machinery, the only code that acts on a version at all —
//     `cat`s VERSION. (`bin/qa-skills-update-check` compares commits, not
//     versions.)
//   - It is not published. A private monorepo of skills has no registry
//     identity to version, which is why sixty-one releases went by without
//     anyone noticing the field was stale.
//   - The three skill package.jsons carry their own unrelated local versions
//     (0.1.0, 0.2.0) that nothing syncs either, so a "keep them in step" rule
//     would already be inconsistent with the repo's own practice.
//
// `private: true` is the other half of the same decision: `version` is only
// mandatory for a publishable package, so removing one without asserting the
// other would leave `npm publish` as a live path with no version to publish.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const packageJson = () => JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'))

describe('the repo has exactly one version', () => {
  it('keeps it in VERSION, as a bare dotted-numeric string', () => {
    expect(readFileSync(join(REPO_ROOT, 'VERSION'), 'utf8').trim()).toMatch(/^\d+(?:\.\d+)+$/)
  })

  // Restoring this field re-creates the drift: the release step does not touch
  // package.json, so a version added here is stale by the next release and
  // states something false to everyone who reads it.
  it('does not keep a second copy in package.json', () => {
    expect(packageJson()).not.toHaveProperty('version')
  })

  it('marks the package private, which is what makes the missing version correct', () => {
    expect(packageJson().private).toBe(true)
  })
})
