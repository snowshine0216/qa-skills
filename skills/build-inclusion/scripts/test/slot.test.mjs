import { describe, it, expect } from 'vitest'
import { slotPrefix, readSlot } from '../lib/slot.mjs'

const K3S = {
  QA_ENV_TEC_L_1_KIND: 'k3s',
  QA_ENV_TEC_L_1_HOST: '10.0.0.1',
  QA_ENV_TEC_L_1_SSH_USER: 'admin',
  QA_ENV_TEC_L_1_SSH_PASS: 's3cret',
  QA_ENV_TEC_L_1_LIBRARY_URL: 'https://h/MicroStrategyLibrary/',
  QA_ENV_TEC_L_1_PROXY: 'http://p:8080',
}

describe('slotPrefix', () => {
  it('upper-cases and replaces dashes', () => {
    expect(slotPrefix('tec-l-1')).toBe('QA_ENV_TEC_L_1_')
  })
})

describe('readSlot', () => {
  it('reads a k3s slot with defaults', () => {
    expect(readSlot(K3S, 'TEC_L_1')).toEqual({
      slot: {
        name: 'TEC_L_1',
        kind: 'k3s',
        host: '10.0.0.1',
        sshUser: 'admin',
        sshPass: 's3cret',
        namespace: 'microstrategy',
        libraryUrl: 'https://h/MicroStrategyLibrary',
        proxy: 'http://p:8080',
        eksAlias: null,
        envManageUrl: 'http://10.23.35.208:8073',
      },
    })
  })
  it('reads an eks slot', () => {
    const { slot } = readSlot({ QA_ENV_X_KIND: 'eks', QA_ENV_X_EKS_ALIAS: 'u6btx' }, 'X')
    expect(slot).toMatchObject({ kind: 'eks', eksAlias: 'u6btx', libraryUrl: null })
  })
  it('names the missing keys', () => {
    expect(readSlot({ QA_ENV_X_KIND: 'k3s' }, 'X')).toEqual({
      error: 'env slot X is missing QA_ENV_X_HOST, QA_ENV_X_SSH_USER, QA_ENV_X_SSH_PASS',
    })
    expect(readSlot({ QA_ENV_X_KIND: 'eks' }, 'X').error).toMatch(/QA_ENV_X_EKS_ALIAS/)
  })
  it('rejects an absent or unsupported kind', () => {
    expect(readSlot({}, 'X').error).toMatch(/QA_ENV_X_KIND must be k3s or eks/)
    expect(readSlot({ QA_ENV_X_KIND: 'tanzu' }, 'X').error).toMatch(/k3s or eks/)
  })
  it('rejects unsafe host, user, or namespace values', () => {
    expect(readSlot({ ...K3S, QA_ENV_TEC_L_1_NAMESPACE: 'ns; rm -rf /' }, 'TEC_L_1').error).toMatch(/NAMESPACE/)
    expect(readSlot({ ...K3S, QA_ENV_TEC_L_1_HOST: '-oProxyCommand=x' }, 'TEC_L_1').error).toMatch(/HOST/)
  })
})
