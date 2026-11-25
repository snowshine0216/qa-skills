// T3.5 (owner-approved 2026-11-25): the persistent report-mode application for the Bombadil backtest, copied from
// the default Library application's settings with Remove Objects = Remove from the report. Idempotent: reuses an
// application of the same name. Prints its id and the setting read back.
import { libraryUrl, login, readEnv } from './rest.mjs';
const SOURCE = 'C2B2023642F6753A2EF159A75E0CFF29';
const NAME = 'APP_FORMAL_BACKTEST_ReportMode';
const DESC = 'Formal-integration Bombadil backtest (ADR 0059, T3.5); Remove Objects = Remove from the report. Persistent; created 2026-11-25 by qa-skills. Please do not delete.';
const DROP = ['id', 'dateCreated', 'dateModified', 'objectVersion', 'ownerId', 'objectNames', 'parentObjectId', 'parentId',
  'accessGranted', 'tenantId', 'tenantName', 'isDefault', 'systemStatusList'];
const env = readEnv();
const s = await login(libraryUrl(env), env.QA_LIBRARY_ADMINISTRATOR_USER, env.QA_LIBRARY_ADMINISTRATOR_PASS);
const check = async (id) => {
  const g = await s.call('GET', 'api/v2/applications/' + id);
  return { id, status: g.status, name: g.json?.name, rfr: g.json?.reportSettings?.dropZoneRemoveFromReportByDefault };
};
try {
  const list = await s.call('GET', 'api/v2/applications');
  const existing = (list.json?.applications || []).find((a) => a.name === NAME);
  if (existing) { console.log(JSON.stringify({ reused: true, ...(await check(existing.id)) })); process.exit(0); }
  const src = (await s.call('GET', 'api/v2/applications/' + SOURCE + '?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL')).json;
  const body = Object.fromEntries(Object.entries(src).filter(([k]) => !DROP.includes(k)));
  const next = { ...body, name: NAME, description: DESC, objectNames: [{ localeId: 1033, name: NAME, description: DESC }],
    reportSettings: { ...(src.reportSettings || {}), openInEditWithDataMode: false, dropZoneRemoveFromReportByDefault: true } };
  const c = await s.call('POST', 'api/v2/applications', next);
  const id = (c.location || '').split('/').pop() || c.json?.id;
  console.log(JSON.stringify({ created: c.status, error: c.status >= 300 ? (c.json?.message || c.text) : undefined, ...(id ? await check(id) : {}) }));
} finally { await s.logout(); }
