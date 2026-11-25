// Read-only: a report's definition summary through the modeling service as the lane (view filter, thresholds,
// template units). Usage: node report-def.mjs <reportId> [...]
import { readEnv } from './rest.mjs';
import { apiBase, libraryRest } from '../../../../skills/automation-review/scripts/lib/hand/setup/rest.mjs';
const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const env = readEnv();
const baseUrl = env.QA_ENV_TEC_L_1183620_LIBRARY_URL;
const rest = libraryRest({ baseUrl, fetch });
const base = apiBase(baseUrl);
const login = await rest.login({ user: env.QA_FORMAL_BACKTEST_USER, password: env.QA_FORMAL_BACKTEST_PASS });
const H = { 'X-MSTR-AuthToken': login.session.token, Cookie: login.session.cookie, 'X-MSTR-ProjectID': PROJECT };
const summarize = (j) => {
  const d = j?.definition || {};
  const grid = d.grid || d.template || {};
  const names = (axis) => (axis?.units || []).map((u) => u.name || u.type);
  return { name: j?.information?.name, viewFilter: JSON.stringify(d.viewFilter ?? grid.viewFilter ?? null).slice(0, 300),
    filter: JSON.stringify(d.filter ?? null).slice(0, 200), thresholds: JSON.stringify(grid.thresholds ?? d.thresholds ?? null).slice(0, 300),
    rows: names(grid.rows), columns: names(grid.columns), pageBy: names(grid.pageBy), keys: Object.keys(d), gridKeys: Object.keys(grid) };
};
try {
  for (const id of process.argv.slice(2)) {
    const r = await fetch(base + 'api/model/reports/' + id + '?showExpressionAs=tree', { headers: H });
    const j = r.ok ? await r.json() : null;
    if (process.env.RAW) console.log(JSON.stringify(j).slice(0, Number(process.env.RAW)));
    console.log(JSON.stringify({ id, status: r.status, topKeys: Object.keys(j || {}), ...(j ? summarize(j) : { body: (await r.text()).slice(0, 200) }) }));
  }
} finally { await rest.logout(login.session); }
