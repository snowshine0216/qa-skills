import { describe, it, expect } from 'vitest'
import { readSlotImages } from '../../lib/io/deployed.mjs'

const REG = 'jfrog.internal.microstrategy.com/mstr-docker-ci-virtual'
const K3S_SLOT = { kind: 'k3s', host: 'h', sshUser: 'u', sshPass: 'pw', namespace: 'microstrategy' }

const k3sJson = JSON.stringify({
  items: [{ kind: 'StatefulSet', metadata: { name: 'x-iserver' }, spec: { template: { spec: { containers: [{ image: `${REG}/iserver:m2021-.-11.6.1200.00477` }] } } } }],
})

describe('readSlotImages (k3s)', () => {
  it('reads images over ssh with the password on stdin only', () => {
    const calls = []
    const run = (command) => { calls.push(command); return { status: 0, stdout: k3sJson, stderr: '' } }
    expect(readSlotImages(K3S_SLOT, { run, env: {} })).toEqual({
      images: { iserver: 'm2021-.-11.6.1200.00477' },
      walkStart: null,
      source: 'k3s ssh u@h namespace microstrategy',
    })
    expect(calls[0].args.join(' ')).not.toContain('pw')
    expect(calls[0].input).toBe('pw\n')
  })
  it('retries once when ssh fails auth with exit 255 (sshpass pty race)', () => {
    const results = [
      { status: 255, stdout: '', stderr: 'Permission denied, please try again.\n' },
      { status: 0, stdout: k3sJson, stderr: '' },
    ]
    const calls = []
    const run = (command) => { calls.push(command); return results[calls.length - 1] }
    expect(readSlotImages(K3S_SLOT, { run, env: {} }).images).toEqual({ iserver: 'm2021-.-11.6.1200.00477' })
    expect(calls).toHaveLength(2)
  })
  it('throws with the exit status when ssh keeps failing, after one retry', () => {
    const calls = []
    const run = () => { calls.push(1); return { status: 255, stdout: '', stderr: 'Permission denied\n' } }
    expect(() => readSlotImages(K3S_SLOT, { run, env: {} })).toThrow(/k3s image read failed \(exit 255\): Permission denied/)
    expect(calls).toHaveLength(2)
  })
  it('does not retry other failures', () => {
    const calls = []
    const run = () => { calls.push(1); return { status: 1, stdout: '', stderr: 'sudo: a password is required\n' } }
    expect(() => readSlotImages(K3S_SLOT, { run, env: {} })).toThrow(/exit 1/)
    expect(calls).toHaveLength(1)
  })
})

describe('readSlotImages (eks)', () => {
  it('resolves the alias then reads imageTags and buildNumber', () => {
    const cr = JSON.stringify({ items: [{ spec: { imageTags: { iserver: 't1' }, buildNumber: '11.6.1200.0090' } }] })
    const run = (command) => (command.cmd === 'bash'
      ? { status: 0, stdout: 'env-abc\n', stderr: '' }
      : { status: 0, stdout: cr, stderr: '' })
    const slot = { kind: 'eks', eksAlias: 'u6btx' }
    expect(readSlotImages(slot, { run, env: {}, eksDir: '/eks', resolveScript: '/r.sh' })).toEqual({
      images: { iserver: 't1' },
      walkStart: '11.6.1200.0090',
      source: 'eks MstrEnvironment env-abc',
    })
  })
})
