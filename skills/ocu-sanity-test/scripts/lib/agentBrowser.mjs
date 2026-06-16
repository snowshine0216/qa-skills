import { spawnSync } from 'node:child_process'

function findArgs(target, verb, value) {
  if (target?.role) {
    return ['find', 'role', target.role, verb, '--name', target.name, ...(value !== undefined ? [value] : [])]
  }
  if (target?.text) {
    return ['find', 'text', target.text, verb, ...(value !== undefined ? [value] : [])]
  }
  if (target?.label) {
    return ['find', 'label', target.label, verb, ...(value !== undefined ? [value] : [])]
  }
  if (target?.css) {
    return [verb, target.css, ...(value !== undefined ? [value] : [])]
  }
  throw new Error(`step target has no locator: ${JSON.stringify(target)}`)
}

export function buildArgs(step, resolvedValue, screenshotPath, opts = {}) {
  switch (step.action) {
    case 'open':
      return ['open', resolvedValue, ...(opts.headed ? ['--headed'] : [])]
    case 'press':
      return ['press', resolvedValue]
    case 'screenshot':
      return ['screenshot', screenshotPath]
    case 'wait': {
      const w = step.wait ?? {}
      if (w.text) return ['wait', '--text', w.text]
      if (w.url) return ['wait', '--url', w.url]
      if (w.load) return ['wait', '--load', w.load]
      if (w.fn) return ['wait', '--fn', w.fn]
      throw new Error(`wait step needs text|url|load|fn: ${step.id}`)
    }
    case 'click':
      return findArgs(step.target, 'click')
    case 'check':
      return findArgs(step.target, 'check')
    case 'fill':
      return findArgs(step.target, 'fill', resolvedValue)
    case 'type':
      return findArgs(step.target, 'type', resolvedValue)
    case 'select':
      return findArgs(step.target, 'select', resolvedValue)
    case 'upload':
      return findArgs(step.target, 'upload', resolvedValue)
    default:
      throw new Error(`buildArgs: unhandled action ${step.action}`)
  }
}

export function runCommand(args, { cwd } = {}) {
  const res = spawnSync('agent-browser', args, { encoding: 'utf8', cwd })
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' }
}
