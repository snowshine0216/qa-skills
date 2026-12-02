// I/O edge: the real dependencies the CLI injects into the pure core.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runCommand, runInherit, resolveBin } from './runner.mjs'
import { githubClient } from './github.mjs'
import { devopsClient } from './devops.mjs'
import { readSlotImages } from './deployed.mjs'
import { readAppInfo, installedAppPath } from './ios.mjs'
import { fetchServed } from './served.mjs'
import { latestFetchedAppPath } from '../ios.mjs'
import { jenkinsClient } from '../find/jenkins.mjs'

const SKILLS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const EKS_SCRIPTS = join(SKILLS_DIR, 'eks-env', 'scripts')
const JENKINS_SCRIPT = join(SKILLS_DIR, 'jenkins', 'scripts', 'jenkins.mjs')
const SIM_DEVICES = join(homedir(), 'Library', 'Developer', 'CoreSimulator', 'Devices')

// Homebrew binaries are not always on PATH for non-interactive callers.
function binRunner() {
  const bins = {
    gh: resolveBin('gh', ['/opt/homebrew/bin/gh']),
    sshpass: resolveBin('sshpass', ['/opt/homebrew/bin/sshpass', '/usr/local/bin/sshpass']),
  }
  return (command) => runCommand({ ...command, cmd: bins[command.cmd] ?? command.cmd })
}

function latestAppPathFor(mainRoot) {
  return (branch) => {
    const path = latestFetchedAppPath(mainRoot, branch)
    return existsSync(path) ? path : null
  }
}

function slotImagesReader({ config, env, run }) {
  const eksDir = config.EKS_DIR || join(homedir(), 'Documents', 'Repository', 'eks')
  return (slot) => readSlotImages(slot, { run, env, eksDir, resolveScript: join(EKS_SCRIPTS, 'resolve-ns.sh') })
}

export function realCheckDeps({ config, env, mainRoot }) {
  const run = binRunner()
  return {
    config,
    now: () => new Date(),
    github: githubClient(run, 'gh'),
    devops: devopsClient(globalThis.fetch),
    readSlotImages: slotImagesReader({ config, env, run }),
    readAppInfo: (path) => readAppInfo(path, run),
    installedApp: (query) => installedAppPath(query, { run, devicesRoot: SIM_DEVICES }),
    latestAppPath: latestAppPathFor(mainRoot),
    served: (url, proxy) => fetchServed(url, proxy, run, env),
  }
}

export function realFindDeps() {
  const run = binRunner()
  return {
    now: () => new Date(),
    github: githubClient(run, 'gh'),
    devops: devopsClient(globalThis.fetch),
    jenkins: jenkinsClient(run, process.execPath, JENKINS_SCRIPT),
  }
}

export function realUpgradeDeps({ config, env }) {
  return {
    config,
    readSlotImages: slotImagesReader({ config, env, run: binRunner() }),
    fetchFn: globalThis.fetch,
    run: runInherit,
    scriptPath: join(EKS_SCRIPTS, 'apply-jfrog-images.sh'),
  }
}
