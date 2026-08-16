export const optionValue = (args, name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : null
}

export const reconcileOptions = (args) => {
  const live = args.includes('--live')
  const projects = (optionValue(args, '--projects') ?? '').split(',').filter(Boolean)
  const keys = (optionValue(args, '--keys') ?? '').split(',').filter(Boolean)
  const outputDir = optionValue(args, '--output-dir')
  if (args.includes('--projects') || live) {
    const isExactScope = hasExactSourceScope(projects)
    if (!live || !outputDir || !isExactScope) {
      throw Object.assign(new Error(
        'reconcile requires --live --projects exactly BCFR,BCED,BCDA,BCVE,BCIN --output-dir <dir>'
      ), { type: 'USAGE_ERROR' })
    }
    return { live, projects, outputDir }
  }
  const invalidKey = keys.find((key) => !/^[A-Z][A-Z0-9]+-\d+$/.test(key))
  if (keys.length === 0 || !outputDir || invalidKey) {
    throw Object.assign(
      new Error('reconcile requires --keys <JIRA-1,JIRA-2> --output-dir <dir>'),
      { type: 'USAGE_ERROR' }
    )
  }
  return { keys, outputDir }
}
import { hasExactSourceScope } from './source-scope.mjs'
