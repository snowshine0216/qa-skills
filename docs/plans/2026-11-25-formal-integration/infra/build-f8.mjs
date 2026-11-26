// T3.5: reduce the F8 copy to exactly Category + Revenue (model units A and M) and save it in place. Opens the copy
// under APP_FORMAL_BACKTEST_ReportMode, where the chip "x" removes from the report, clicks "x" on every other unit,
// then File > Save (two-click: the User Comments dialog's okBtn) and asserts the save on the wire.
// Usage: node build-f8.mjs <appId> <f8ReportId> <outDir>
import fs from 'node:fs';
import { chromium } from 'playwright';
import { readEnv } from './rest.mjs';

const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const KEEP = ['Category', 'Revenue', 'Metric Names'];
const [APP, REPORT, OUT] = process.argv.slice(2);
const env = readEnv();
const LIB = env.QA_ENV_TEC_L_1183620_LIBRARY_URL.replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const state = (page) => page.evaluate(() => {
  const zone = (c) => [...document.querySelectorAll('.template-editor-content-' + c)].filter((e) => e.offsetHeight > 0)
    .flatMap((z) => [...z.querySelectorAll('.object-card-item-unit')].map((u) => u.textContent.trim()));
  return { ro: [...document.querySelectorAll('.reportObjectsContainer .object-item-container')].map((o) => o.getAttribute('aria-label') || o.textContent.trim()),
    pageby: zone('pageby'), rows: zone('rows'), columns: zone('columns'), metrics: zone('metrics') };
});

async function removeOthers(page) {
  for (let i = 0; i < 8; i++) {
    const s = await state(page);
    const extra = [...s.pageby, ...s.rows, ...s.columns, ...s.metrics].find((n) => !KEEP.includes(n));
    if (!extra) return s;
    const unit = page.locator('.object-card-item-unit').filter({ hasText: new RegExp('^' + extra + '$') }).first();
    await unit.hover();
    await sleep(400);
    await unit.locator('span.clear-icon').click();
    await sleep(5000);
  }
  return state(page);
}

async function save(page, saves) {
  await page.mouse.move(80, 20); await page.mouse.down(); await page.mouse.up(); await sleep(2000);
  await page.locator('[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]').click();
  await sleep(2500);
  const ok = page.locator('.mstrmojo-Button.okBtn');
  if (await ok.count()) { await ok.first().click(); }
  for (let i = 0; i < 30 && !saves.length; i++) await sleep(1000);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true })).newPage();
page.on('dialog', (d) => d.dismiss());
const saves = [];
page.on('response', (r) => { if (/\/instances\/save/.test(r.url()) && r.request().method() === 'POST') saves.push(r.status()); });
const result = {};
try {
  await page.goto(LIB + '/auth/ui/loginPage', { timeout: 90000 });
  await page.locator('#loginForm input[name=username]').fill(env.QA_FORMAL_BACKTEST_USER);
  await page.locator('#loginForm input[name=password]').fill(env.QA_FORMAL_BACKTEST_PASS);
  await page.locator('#loginButton').click({ noWaitAfter: true });
  await page.waitForURL((u) => !String(u).includes('/auth/'), { timeout: 60000 });
  await sleep(8000);
  await page.goto(LIB + '/app/config/' + APP + '/' + PROJECT + '/' + REPORT + '/K53--K46/edit', { timeout: 90000 });
  for (let i = 0; i < 90 && !(await page.locator('.object-card-item-unit').count()); i++) await sleep(1000);
  await sleep(6000);
  result.before = await state(page);
  result.after = await removeOthers(page);
  await page.screenshot({ path: OUT + '/f8-before-save.png' });
  const exact = JSON.stringify([...result.after.ro].sort()) === JSON.stringify(['Category', 'Revenue']);
  result.exact = exact;
  if (exact) { await save(page, saves); result.saves = saves; }
  await page.screenshot({ path: OUT + '/f8-after-save.png' });
} catch (e) {
  result.error = e.message.slice(0, 300);
  await page.screenshot({ path: OUT + '/f8-error.png' }).catch(() => {});
} finally { await browser.close(); }
fs.writeFileSync(OUT + '/f8-build.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
