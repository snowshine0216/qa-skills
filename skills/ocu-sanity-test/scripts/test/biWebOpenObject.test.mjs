import { describe, it, expect } from 'vitest'
import { biWebOpenObject, resolveBiWebFolderName, resolveBiWebProjectName } from '../lib/handlers/biWebOpenObject.mjs'

// Boundary mock: agent-browser via ctx.runCommand. `eval` answers by expression shape:
// anchor clicks (querySelectorAll('a')) succeed, the content poll succeeds, and the project-login
// form is simulated PRESENT (FULL_LOGIN true) — with `#Uid` clearing on the next check.
function mockCtx({ authMode }) {
  const calls = []
  const runCommand = (argv) => {
    calls.push(argv)
    if (argv[0] === 'eval') {
      const e = argv[1]
      if (e.includes("querySelectorAll('a')")) return { status: 0, stdout: 'true', stderr: '' } // anchor clicks
      if (e.includes('innerText')) return { status: 0, stdout: 'true', stderr: '' } // object content present
      if (e.includes('/Login/') && e.includes("querySelector('#Uid')") && e.includes('&&'))
        return { status: 0, stdout: 'true', stderr: '' } // FULL_LOGIN present
      if (e.trim() === "!document.querySelector('#Uid')") return { status: 0, stdout: 'true', stderr: '' } // form cleared
      return { status: 0, stdout: 'false', stderr: '' }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: '/tmp/run', runCommand, calls, headed: true, config: { authMode } }
}

describe('biWebOpenObject login guard', () => {
  it('oidc mode: never fills #Uid/#Pwd even when the project-login form appears', async () => {
    const ctx = mockCtx({ authMode: 'oidc' })
    const r = await biWebOpenObject({ url: 'http://web', project: 'Platform Analytics', folder: 'My Reports', name: 'R01' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'fill' && c[1] === '#Uid')).toBe(false)
    expect(ctx.calls.some((c) => c[0] === 'fill' && c[1] === '#Pwd')).toBe(false)
  })

  it('form mode: fills #Uid/#Pwd when the project-login form appears', async () => {
    const ctx = mockCtx({ authMode: 'form' })
    const r = await biWebOpenObject({ url: 'http://web', project: 'Platform Analytics', folder: 'My Reports', name: 'R01', user: 'u1', pass: 'p1' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['fill', '#Uid', 'u1'])
    expect(ctx.calls).toContainEqual(['fill', '#Pwd', 'p1'])
  })
})

describe('resolveBiWebProjectName', () => {
  it('maps the requested Platform Analysis project to the live BI Web label', () => {
    expect(resolveBiWebProjectName('Platform Analysis')).toBe('Platform Analytics')
  })

  it('leaves other project names unchanged', () => {
    expect(resolveBiWebProjectName('MicroStrategy Tutorial')).toBe('MicroStrategy Tutorial')
  })
})

describe('resolveBiWebFolderName', () => {
  it('defaults to the historical Shared Reports folder when none is provided', () => {
    expect(resolveBiWebFolderName()).toBe('Shared Reports')
  })

  it('uses the requested folder for objects saved outside Shared Reports', () => {
    expect(resolveBiWebFolderName('My Reports')).toBe('My Reports')
  })
})
