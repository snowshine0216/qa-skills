const keyFor = (args) => JSON.stringify(args)

export function createFrozenJenkins(jenkins) {
  const cache = new Map()
  const listBuildRows = async (...args) => {
    const key = keyFor(args)
    if (!cache.has(key)) cache.set(key, Promise.resolve(jenkins.listBuildRows(...args)).then(structuredClone))
    return structuredClone(await cache.get(key))
  }
  return { ...jenkins, listBuildRows }
}
