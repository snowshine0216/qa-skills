import { readFileSync } from 'node:fs'
import { buildScenario2BrowserPrompt } from '../../../lib/scenario2/browser/build-browser-prompt.mjs'

export const playwrightConfig = JSON.parse(readFileSync(new URL('../../../../playwright.config.json', import.meta.url), 'utf8'))
const locale = {
  locale: 'zh-CN', language: 'Chinese (Simplified)', user: 'testuser', pass: 'testpass',
  url: 'https://mstr.example.com/MicroStrategyLibrary/app', numberFormat: '1,234,567.89',
  datetimeFormat1: 'yyyy-M-d H:mm:ss', datetimeFormat2: 'yyyy-MM-dd H:mm:ss',
}
const inputs = { numberValue: '12,344.44', datetimeValue: '2022-5-15 21:01:15' }
const objects = {
  dashboardAuthoring: { name: 'D11_Dash_Auth' }, reportAuthoring: { name: 'R01_Year/Dat/Cost/Rev' },
  libraryToolbar: { name: 'D20_Bookmark+Share' },
}
const outputDir = '/tmp/output/locale-test/scenario2/zh-CN'
const browser = { headless: false, sessionName: 'locale-s2-zh-cn', configPath: '/repo/skills/locale-test/playwright.config.json' }

export const buildPrompt = (overrides = {}) => buildScenario2BrowserPrompt({
  locale, objects, inputs, outputDir, browser: { ...browser, ...overrides },
})
