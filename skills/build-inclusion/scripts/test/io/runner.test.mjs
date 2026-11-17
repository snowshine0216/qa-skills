import { describe, it, expect } from 'vitest'
import { runCommand, resolveBin } from '../../lib/io/runner.mjs'

describe('runCommand (real subprocess)', () => {
  it('returns status and stdout, feeding stdin from input', () => {
    const result = runCommand({
      cmd: process.execPath,
      args: ['-e', 'process.stdin.on("data", d => process.stdout.write(String(d).toUpperCase()))'],
      input: 'hello',
    })
    expect(result).toMatchObject({ status: 0, stdout: 'HELLO' })
  })
  it('passes env explicitly', () => {
    const result = runCommand({
      cmd: process.execPath,
      args: ['-e', 'process.stdout.write(process.env.BI_PROBE ?? "none")'],
      env: { ...process.env, BI_PROBE: 'yes' },
    })
    expect(result.stdout).toBe('yes')
  })
  it('reports a missing binary as status null with an error', () => {
    const result = runCommand({ cmd: '/nonexistent/bin/x', args: [] })
    expect(result.status).toBeNull()
    expect(result.error).toMatch(/ENOENT/)
  })
})

describe('resolveBin', () => {
  it('prefers the first existing candidate, else the bare name', () => {
    expect(resolveBin('gh', ['/a/gh', '/b/gh'], (p) => p === '/b/gh')).toBe('/b/gh')
    expect(resolveBin('gh', ['/a/gh'], () => false)).toBe('gh')
  })
})
