// T3.5 precheck for the dedicated lane: under APP_FORMAL_BACKTEST_ReportMode, the chip "x" is shown and removes the
// object from Report Objects (report mode). Never saves: the browser closes after reading the working instance. Run
// close-lane-sessions.mjs afterwards (the logout). Usage: node precheck-lane.mjs <appId> <reportId> <outDir>
import fs from 'node:fs';
import { chromium } from 'playwright';
import { readEnv } from './rest.mjs';

const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const [APP, REPORT, OUT] = process.argv.slice(2);
const env = readEnv();
const LIB = env.QA_ENV_TEC_L_1183620_LIBRARY_URL.replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const editorState = (page) => page.evaluate(() => {
  const zone = (c) => [...document.querySelectorAll('.template-editor-content-' + c)].filter((e) => e.offsetHeight > 0)
    .flatMap((z) => [...z.querySelectorAll('.object-card-item-unit')].map((u) => u.textContent.trim()));
  const undo = document.querySelector('[data-feature-id=report-authoring-toolbar-undo]');
  return { url: location.pathname,
    ro: [...document.querySelectorAll('.reportObjectsContainer .object-item-container')].map((o) => o.getAttribute('aria-label') || o.textContent.trim()),
    pageby: zone('pageby'), rows: zone('rows'), columns: zone('columns'), metrics: zone('metrics'),
    clearIcons: document.querySelectorAll('.object-card-item-unit span.clear-icon').length,
    undoDisabled: undo ? (undo.className.includes('disabled') || undo.getAttribute('aria-disabled') === 'true') : null };
});

async function login(page) {
  await page.goto(LIB + '/auth/ui/loginPage', { timeout: 90000 });
  await page.locator('#loginForm input[name=username]').fill(env.QA_FORMAL_BACKTEST_USER);
  await page.locator('#loginForm input[name=password]').fill(env.QA_FORMAL_BACKTEST_PASS);
  await page.locator('#loginButton').click({ noWaitAfter: true });
  await page.waitForURL((u) => !String(u).includes('/auth/'), { timeout: 60000 });
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: true });
const page = await ctx.newPage();
page.on('dialog', (d) => d.dismiss());
const result = {};
try {
  await login(page);
  await page.goto(LIB + '/app/config/' + APP + '/' + PROJECT + '/' + REPORT + '/K53--K46/edit', { timeout: 90000 });
  for (let i = 0; i < 90 && !(await page.locator('.object-card-item-unit').count()); i++) await sleep(1000);
  await sleep(6000);
  result.before = await editorState(page);
  await page.screenshot({ path: OUT + '/before.png' });
  const target = [...result.before.rows, ...result.before.columns].find((n) => n !== 'Metric Names');
  result.target = target;
  if (target) {
    const unit = page.locator('.object-card-item-unit').filter({ hasText: new RegExp('^' + target + '$') }).first();
    await unit.hover();
    await unit.locator('span.clear-icon').click();
    await sleep(8000);
    result.after = await editorState(page);
    await page.screenshot({ path: OUT + '/after-x.png' });
  }
} catch (e) {
  result.error = e.message.slice(0, 300);
  await page.screenshot({ path: OUT + '/error.png' }).catch(() => {});
} finally {
  await browser.close();
}
result.removedFromReport = Boolean(result.after && result.target && !result.after.ro.includes(result.target) && result.before.ro.includes(result.target));
fs.writeFileSync(OUT + '/precheck.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
