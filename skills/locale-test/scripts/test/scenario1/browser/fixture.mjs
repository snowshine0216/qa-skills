import { buildBrowserPrompt } from '../../../lib/scenario1/browser/build-browser-prompt.mjs'

export const outputDir = '/tmp/output/locale-test/nl-BE'

const locale = {
  locale: 'nl-BE', language: 'Dutch (Belgium)', user: 'testuser', pass: 'testpass',
  url: 'https://mstr.example.com/MicroStrategyLibrary/app',
  numberFormat: '1.234.567,89', datetimeFormat1: 'd/MM/yyyy H:mm:ss', datetimeFormat2: 'yyyy-MM-dd H:mm:ss',
}
const dashboard = { id: 'DASH123', name: 'Test Dashboard' }
const inputs = { numberValue: '1.234,44', datetimeValue: '15/03/2022 21:01:15', datetimeValue2: '2022-05-16 21:01:15' }
const browser = { sessionName: 'locale-s1-nl-be', configPath: '/repo/skills/locale-test/playwright.config.json' }

export const buildPrompt = () => buildBrowserPrompt({ locale, dashboard, inputs, outputDir, browser })
