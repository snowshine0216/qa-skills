// Git's inherited routing overrides cwd/-C, including index, objects and config.
// Return a new environment so the caller and later service configuration stay intact.
export const gitEnvironment = (environment) => Object.fromEntries(
  Object.entries(environment).filter(([name]) => !name.startsWith('GIT_')),
)
