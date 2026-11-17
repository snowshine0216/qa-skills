import { describe, it, expect } from 'vitest'
import { fetchServed } from '../../lib/io/served.mjs'

describe('fetchServed', () => {
  it('returns status and body via curl with the proxy', () => {
    const calls = []
    const run = (command) => { calls.push(command); return { status: 0, stdout: 'code();\n200', stderr: '' } }
    expect(fetchServed('https://h/a.js', 'http://p:1', run, { PATH: '/bin' })).toEqual({ status: 200, body: 'code();' })
    expect(calls[0].env).toMatchObject({ PATH: '/bin', HTTPS_PROXY: 'http://p:1' })
    expect(calls[0].args.join(' ')).not.toContain('p:1')
  })
  it('throws when curl itself fails', () => {
    const run = () => ({ status: 7, stdout: '', stderr: 'curl: (7) Failed to connect\n' })
    expect(() => fetchServed('https://h/a.js', null, run)).toThrow(/curl https:\/\/h\/a.js failed \(exit 7\): curl: \(7\) Failed to connect/)
  })
})
