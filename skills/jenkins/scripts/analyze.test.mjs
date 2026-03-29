import { describe, it, expect } from 'vitest'
import { buildRunKey, chunkArray, checkFeishuConfig, parseAnalyzeArgs } from './analyze.mjs'

describe('buildRunKey', () => {
  it('builds key from ci label + view + timestamp', () => {
    const key = buildRunKey('android_ci', 'SNOW_JOBS', '20260329-163000')
    expect(key).toBe('android_ci-SNOW_JOBS-20260329-163000')
  })

  it('uses job name when no view', () => {
    const key = buildRunKey('web_ci', null, '20260329-163000', 'MyJob')
    expect(key).toBe('web_ci-MyJob-20260329-163000')
  })
})

describe('chunkArray', () => {
  it('splits array into chunks of given size', () => {
    expect(chunkArray([1,2,3,4,5], 2)).toEqual([[1,2],[3,4],[5]])
  })

  it('returns single chunk when array smaller than size', () => {
    expect(chunkArray([1,2], 5)).toEqual([[1,2]])
  })

  it('returns empty array for empty input', () => {
    expect(chunkArray([], 5)).toEqual([])
  })
})

describe('checkFeishuConfig', () => {
  it('returns config when all 3 vars present', () => {
    const config = { FEISHU_APP_ID: 'id', FEISHU_APP_SECRET: 'secret', FEISHU_CHAT_ID: 'chat' }
    const result = checkFeishuConfig(config)
    expect(result).toEqual({ appId: 'id', appSecret: 'secret', chatId: 'chat' })
  })

  it('returns null when FEISHU_CHAT_ID missing', () => {
    expect(checkFeishuConfig({ FEISHU_APP_ID: 'id', FEISHU_APP_SECRET: 'secret' })).toBeNull()
  })

  it('returns null when FEISHU_APP_ID missing', () => {
    expect(checkFeishuConfig({ FEISHU_APP_SECRET: 'secret', FEISHU_CHAT_ID: 'chat' })).toBeNull()
  })

  it('returns null for empty config', () => {
    expect(checkFeishuConfig({})).toBeNull()
  })
})

describe('parseAnalyzeArgs', () => {
  it('extracts ci, view, job, threshold', () => {
    const args = ['--ci', 'android_ci', '--view', 'SNOW_JOBS', '--threshold', '0.5']
    const result = parseAnalyzeArgs(args)
    expect(result).toMatchObject({ ci: 'android_ci', view: 'SNOW_JOBS', threshold: 0.5 })
  })

  it('defaults threshold to 0.7', () => {
    expect(parseAnalyzeArgs(['--ci', 'x'])).toMatchObject({ threshold: 0.7 })
  })

  it('parses --last flag', () => {
    const result = parseAnalyzeArgs(['--ci', 'x', '--job', 'MyJob', '--last'])
    expect(result).toMatchObject({ ci: 'x', job: 'MyJob', last: true })
  })

  it('parses --build and --job flags', () => {
    const result = parseAnalyzeArgs(['--ci', 'x', '--job', 'MyJob', '--build', '42'])
    expect(result).toMatchObject({ job: 'MyJob', build: '42' })
  })
})
