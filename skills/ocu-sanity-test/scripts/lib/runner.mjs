import { resolveStep } from './manifest.mjs'
import { buildArgs } from './agentBrowser.mjs'
import { evalAssert } from './assert.mjs'

const screenshotPathFor = (runDir, part, name) =>
  `${runDir}/parts/${part}/screenshots/${name}`

export async function executeStep(rawStep, ctx) {
  const step = resolveStep(rawStep, ctx.state)
  const shot = step.screenshot ? screenshotPathFor(ctx.runDir, ctx.part, step.screenshot) : undefined
  const screenshot = step.screenshot ?? null

  if (step.handler) {
    const fn = ctx.handlers[step.handler]
    if (!fn) return { status: 'fail', stepId: step.id, screenshot, actual: `handler not registered: ${step.handler}` }
    const res = await fn(step.args ?? {}, ctx)
    if (shot) ctx.runCommand(['screenshot', shot], { cwd: ctx.runDir })
    if ((res.status ?? 'ok') !== 'ok') {
      return { status: 'fail', stepId: step.id, screenshot, ...res }
    }
    if (step.assert) {
      const observed = {
        text: res.text ?? '',
        value: res.value ?? res.text ?? '',
        visible: true,
        download: res.download ?? ctx.lastDownload ?? null,
      }
      if (!evalAssert(step.assert, observed)) {
        return {
          status: 'fail',
          stepId: step.id,
          expected: JSON.stringify(step.assert),
          actual: res.text ?? String(res.download?.size ?? 'n/a'),
          screenshot,
        }
      }
    }
    return { status: 'ok', stepId: step.id, screenshot, ...res }
  }

  const value = step.value
  const args = buildArgs(step, value, shot, { headed: ctx.headed })
  const out = ctx.runCommand(args, { cwd: ctx.runDir })

  if (out.status !== 0) {
    return { status: 'fail', stepId: step.id, expected: 'command exit 0', actual: out.stderr || out.stdout || `exit ${out.status}`, screenshot }
  }

  if (shot) ctx.runCommand(['screenshot', shot], { cwd: ctx.runDir })

  if (step.assert) {
    const observed = { text: out.stdout, value: out.stdout, visible: true, download: ctx.lastDownload ?? null }
    if (!evalAssert(step.assert, observed)) {
      return { status: 'fail', stepId: step.id, expected: JSON.stringify(step.assert), actual: out.stdout, screenshot }
    }
  }

  return { status: 'ok', stepId: step.id, stdout: out.stdout, screenshot }
}
