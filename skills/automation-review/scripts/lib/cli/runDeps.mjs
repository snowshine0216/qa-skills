// The boundaries `run` and `resume` share: default io makers (Jenkins, git, Spectre, files,
// session stamps), the rule pack read, and the profile's home-relative test-repo path.
// TEST SEAM `afterStateSaved(run)`: called after every run.json save (runFolder.saveRun); the
// crash/resume test throws there to stop a run right after a state is saved.
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SIGNAL_IDS, adapter } from '../adapters/wdio-jenkins/index.mjs'
import { createGitIo } from '../io/gitIo.mjs'
import { createJenkinsIo } from '../io/jenkinsIo.mjs'
import { createSpectreIo } from '../io/spectreIo.mjs'
import { createStampIo } from '../io/stampIo.mjs'
import { loadPack } from '../rules/pack.mjs'
import { PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { expandHome } from '../runstate/profile.mjs'
import { createFsIo } from '../runstate/runFolder.mjs'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

export const runDefaults = (deps = {}) => {
  const env = deps.env ?? process.env
  return {
    env,
    now: () => new Date(),
    home: homedir(),
    profilesDir: PROFILES_DIR,
    makeJenkinsIo: (profile, e) => createJenkinsIo({ ci: profile.ci, proxy: profile.network.proxy, env: e }),
    // No clone at the profile path → no git io; cases keep "need spec source" reasons.
    makeGitIo: (profile, e) => (existsSync(profile.testRepo.path) ? createGitIo({ repoPath: profile.testRepo.path, env: e }) : null),
    // Spectre through the profile proxy; downloads only inside this run's folder.
    makeSpectreIo: (profile, runDir) => createSpectreIo({ proxy: profile.network.proxy, baseUrl: profile.spectre.baseUrl, root: runDir }),
    fsIo: createFsIo(),
    packPath: join(SKILL_ROOT, adapter.rulePack),
    stampIo: createStampIo({ env }),
    ...deps,
  }
}

export const withHome = (profile, home) => ({ ...profile, testRepo: { ...profile.testRepo, path: expandHome(profile.testRepo.path, home) } })

/** The rule pack, read and validated (an invalid pack stops the command with exit 1 before run I/O). */
export const readPack = async (packPath, adapterId) => {
  const text = await readFile(packPath, 'utf8').catch((error) => ({ error }))
  if (text.error) return { ok: false, errors: [`pack: cannot read ${packPath} (${text.error.code ?? text.error.message})`] }
  return { ...loadPack(text, { signalIds: SIGNAL_IDS, adapter: adapterId }), path: adapter.rulePack }
}
