import { optionValue } from '../cli-options.mjs'
import { EXACT_SOURCE_PROJECTS, hasExactSourceScope } from '../source-scope.mjs'

export const usage = (message) => Object.assign(new Error(message), { type: 'USAGE_ERROR' })

export const failure = (error) => ({
  exitCode: error.type === 'USAGE_ERROR' ? 1 : 3,
  stdout: '',
  stderr: `${error.message}\n`,
})

export const csv = (value) => (value ?? '').split(',').filter(Boolean)
export const flag = (args, name) => args.includes(name)

export const required = (args, names, message) => {
  const values = Object.fromEntries(names.map((name) => [name, optionValue(args, name)]))
  if (Object.values(values).some((value) => !value)) throw usage(message)
  return values
}

export const requireExactProjects = (args, command) => {
  const projects = csv(optionValue(args, '--projects'))
  if (!hasExactSourceScope(projects)) {
    throw usage(`${command} requires --projects exactly ${EXACT_SOURCE_PROJECTS.join(',')}`)
  }
  return projects
}

export const clock = (runtime) => runtime.now?.() ?? new Date().toISOString()
