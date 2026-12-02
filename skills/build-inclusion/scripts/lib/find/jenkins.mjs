import { firstLine } from '../io/runner.mjs'

const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]/g

const parameters = (actions) => (actions ?? []).flatMap((action) => action?.parameters ?? [])
const parameter = (actions, name) => parameters(actions).find((item) => item?.name === name)?.value ?? null

function imageTag(actions, repository) {
  const raw = parameter(actions, 'METRICS_DOCKER')
  if (!raw || !repository) return null
  try {
    const rows = JSON.parse(String(raw).replace(ANSI, ''))
    if (!Array.isArray(rows)) return null
    return rows.find((row) => row?.DOCKER_BUILD_REPOSITORY === repository
      && row?.DOCKER_BUILD_STATUS === 'PASS')?.DOCKER_BUILD_TAG ?? null
  } catch {
    return null
  }
}

export function parseLatestBuild(build, repository = null) {
  const actions = build?.actions ?? []
  const checkout = actions.find((action) => action?.lastBuiltRevision?.SHA1)?.lastBuiltRevision?.SHA1 ?? null
  return {
    number: build?.number ?? null,
    result: build?.result ?? null,
    url: build?.url ?? null,
    commit: parameter(actions, 'APPLICATION_COMMIT_HASH') ?? checkout,
    version: parameter(actions, 'APPLICATION_VERSION'),
    imageTag: imageTag(actions, repository),
  }
}

const TREE = 'number,result,url,actions[lastBuiltRevision[SHA1],parameters[name,value]]'

export function jenkinsClient(run, nodeBin, scriptPath) {
  return {
    latestBuild(job, repository = null) {
      const args = [scriptPath, '--ci', 'mstr_internal', 'status', '--job', job,
        '--build', 'lastSuccessfulBuild', '--tree', TREE]
      const result = run({ cmd: nodeBin, args })
      if (result.status !== 0) throw new Error(`jenkins ${job} failed: ${firstLine(result.stderr || result.error)}`)
      return parseLatestBuild(JSON.parse(result.stdout), repository)
    },
  }
}
