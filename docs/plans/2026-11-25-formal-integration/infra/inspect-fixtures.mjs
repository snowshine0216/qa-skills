// T3.5: read each fixture copy's editor layout as the lane (default application, never saves). Usage:
//   node inspect-fixtures.mjs <outDir> <Fn=reportId> [...]
import fs from 'node:fs';
import { chromium } from 'playwright';
import { readEnv } from './rest.mjs';

const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const [OUT, ...pairs] = process.argv.slice(2);
const env = readEnv();
const LIB = env.QA_ENV_TEC_L_1183620_LIBRARY_URL.replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const layout = (page) => page.evaluate(() => {
  const zone = (c) => [...document.querySelectorAll('.template-editor-content-' + c)].filter((e) => e.offsetHeight > 0)
    .flatMap((z) => [...z.querySelectorAll('.object-card-item-unit')].map((u) => u.textContent.trim()));
  const text = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetHeight > 0).map((e) => e.innerText.trim().slice(0, 200));
  return { ro: [...document.querySelectorAll('.reportObjectsContainer .object-item-container')].map((o) => o.getAttribute('aria-label') || o.textContent.trim()),
    pageby: zone('pageby'), rows: zone('rows'), columns: zone('columns'), metrics: zone('metrics'),
    filterPanels: text('[class*=filter-panel i], [class*=FilterPanel], [class*=view-filter i]').slice(0, 4),
    headers: [...document.querySelectorAll('.mstrmojo-XtabZone td, [role=columnheader]')].slice(0, 30).map((e) => e.innerText.trim()).filter(Boolean) };
});

async function loginPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss());
  await page.goto(LIB + '/auth/ui/loginPage', { timeout: 90000 });
  await page.locator('#loginForm input[name=username]').fill(env.QA_FORMAL_BACKTEST_USER);
  await page.locator('#loginForm input[name=password]').fill(env.QA_FORMAL_BACKTEST_PASS);
  await page.locator('#loginButton').click({ noWaitAfter: true });
  await page.waitForURL((u) => !String(u).includes('/auth/'), { timeout: 60000 });
  // Let Library home finish its session set-up: leaving at once gave "Session Timed Out" on 6 of 7 fixtures.
  await sleep(8000);
  return { ctx, page };
}

// One fresh login per fixture: a long single session hit "Session Timed Out" on 2026-11-25.
async function inspect(browser, fx, id) {
  const { ctx, page } = await loginPage(browser);
  try {
    await page.goto(LIB + '/app/' + PROJECT + '/' + id + '/K53--K46/edit', { timeout: 90000 });
    for (let i = 0; i < 90 && !(await page.locator('.object-card-item-unit').count()); i++) await sleep(1000);
    await sleep(6000);
    await page.screenshot({ path: OUT + '/' + fx + '.png' });
    return await layout(page);
  } catch (e) {
    return { error: e.message.slice(0, 200) };
  } finally { await ctx.close(); }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = {};
try {
  for (const pair of pairs) {
    const [fx, id] = pair.split('=');
    results[fx] = await inspect(browser, fx, id);
    console.error(fx, JSON.stringify(results[fx]).slice(0, 300));
  }
} finally { await browser.close(); }
fs.writeFileSync(OUT + '/layouts.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results));
