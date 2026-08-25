import { extractDatePattern } from '../../validator-prompt.mjs'
import { browserCommand } from '../commands.mjs'

export function startSection({ locale, objects, inputs, outputDir, browser, screenshots }) {
  const cli = command => browserCommand(browser, command)
  const headed = browser.headless ? '' : ' --headed'
  const datePattern = extractDatePattern(locale.datetimeFormat1)
  return `You are the Scenario 2 browser executor. Use only playwright-cli with the named session below.
Execute every checkpoint in order. After each navigation or click, wait for the target surface and run a fresh snapshot before selecting another ref. Never reuse stale refs.

## Fixed execution context
- Locale: ${locale.locale} (${locale.language})
- Library URL: ${locale.url}
- Username: ${locale.user}
- Password: ${locale.pass}
- Dashboard Authoring object: ${objects.dashboardAuthoring.name}
- Report Authoring object: ${objects.reportAuthoring.name}
- Bookmark/Share toolbar object: ${objects.libraryToolbar.name}
- Number input: ${inputs.numberValue}
- Datetime input: ${inputs.datetimeValue}
- Expected grid date format: ${datePattern}
- Expected report prompt date format: ${datePattern}
- Expected number format: ${locale.numberFormat}
- Extracted output: ${outputDir}/extracted-output.json

## Start and login
\`\`\`bash
${cli(`--config="${browser.configPath}" open --browser=chrome${headed} "${locale.url}"`)}
${cli('resize 1920 1080')}
${cli('snapshot')}
\`\`\`
Log in with the supplied credentials. Wait until real Library home content is visible. Record only the OOTB Library Home strings and capture:
\`\`\`bash
${screenshots['01-library-home.png']}
\`\`\``
}
