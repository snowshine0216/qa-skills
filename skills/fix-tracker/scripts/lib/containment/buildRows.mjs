import { parseApplicationVersion, parseDockerTag } from '../discovery.mjs'

function parameter(actions, name) {
  return actions.flatMap((action) => action?.parameters ?? []).find((item) => item?.name === name)?.value ?? null
}

export function normalizeBuildRows(buildsJson, dockerRepository) {
  return [...(buildsJson?.builds ?? [])].sort((a, b) => a.number - b.number).map((build) => {
    const actions = build.actions ?? []
    const buildData = actions.find((action) => action?.lastBuiltRevision?.SHA1)
    const checkoutSha = buildData?.lastBuiltRevision?.SHA1 ?? parameter(actions, 'APPLICATION_COMMIT_HASH')
    const parsedVersion = parseApplicationVersion(JSON.stringify(build)).value
    return {
      number: build.number,
      result: build.result ?? null,
      version: parsedVersion ?? parameter(actions, 'APPLICATION_VERSION'),
      dockerTag: parseDockerTag(JSON.stringify(build), dockerRepository),
      checkoutSha: checkoutSha ?? null,
      url: build.url ?? null,
    }
  })
}
