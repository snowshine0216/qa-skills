// T3.5 fixture helper for the dedicated lane (QA_FORMAL_BACKTEST_* in ENV_FILE, never argv, never printed).
//   node lane-fixture.mjs list <namePattern>        Tutorial reports matching a name (id, subtype, name, path)
//   node lane-fixture.mjs inventory                 the lane's My Reports (id type name dateModified), sorted
//   node lane-fixture.mjs folder                    the lane's My Reports folder id
//   node lane-fixture.mjs delete <id>               delete a backtest copy (RPT_FORMAL_* in the lane's My Reports only)
//   node lane-fixture.mjs copy <sourceId> <newName> <folderId>  copy a report into that folder (never edits the source)
// LANE_PREFIX overrides the account prefix (default QA_FORMAL_BACKTEST).
import { readEnv } from './rest.mjs';
import { apiBase, libraryRest } from '../../../../skills/automation-review/scripts/lib/hand/setup/rest.mjs';

const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const MY_REPORTS = 20; // EnumDSSXMLFolderNames.DssXmlFolderNameProfileReports
const PROFILE = 19; // the user's profile folder (My Answers, My Dashboards, My Reports, ...)

const getJson = async (base, session, path) => {
  const res = await fetch(base + path, { headers: { 'X-MSTR-AuthToken': session.token, Cookie: session.cookie, 'X-MSTR-ProjectID': PROJECT } });
  if (!res.ok) throw new Error('GET ' + path.split('?')[0] + ' -> ' + res.status);
  return res.json();
};
const commands = {
  list: async ({ base, session, args }) => {
    const name = args[0] ? '&name=' + encodeURIComponent(args[0]) + '&pattern=4' : '';
    const r = await getJson(base, session, 'api/searches/results?type=3&limit=300&getAncestors=true' + name);
    return r.result.map((o) => [o.id, o.subtype, o.name, (o.ancestors || []).map((a) => a.name).join('/')].join('\t'));
  },
  // Every report in the lane's profile (search, so a recreated My Reports folder cannot hide the copies; seen
  // 2026-11-26 after a host outage) plus the predefined My Reports folder, with dateModified: the per-run diff.
  inventory: async ({ base, session }) => {
    const env = readEnv();
    const user = env[(process.env.LANE_PREFIX || 'QA_FORMAL_BACKTEST') + '_USER'];
    const found = await getJson(base, session, 'api/searches/results?type=3&limit=500&getAncestors=true&name=RPT_FORMAL&pattern=4');
    const mine = found.result.filter((o) => (o.ancestors || []).some((a) => a.name.endsWith('(' + user + ')')));
    const predefined = await getJson(base, session, 'api/folders/preDefined/' + MY_REPORTS);
    const rows = [...mine, ...predefined].map((o) => [o.id, o.type, o.name, o.dateModified].join(' '));
    return [...new Set(rows)].sort();
  },
  folder: async ({ base, session }) => {
    const items = await getJson(base, session, 'api/folders/preDefined/' + PROFILE);
    return items.filter((f) => f.type === 8 && f.name === 'My Reports').map((f) => f.id);
  },
  // Deletes only a backtest copy: an RPT_FORMAL_ report in the lane's own My Reports.
  delete: async ({ base, session, args }) => {
    const [id] = args;
    const mine = await getJson(base, session, 'api/folders/preDefined/' + MY_REPORTS);
    const hit = mine.find((o) => o.id === id && /^RPT_FORMAL_/.test(o.name));
    if (!hit) throw new Error('refused: ' + id + ' is not an RPT_FORMAL_ report in the lane My Reports');
    const res = await fetch(base + 'api/objects/' + id + '?type=3', { method: 'DELETE', headers: { 'X-MSTR-AuthToken': session.token, Cookie: session.cookie, 'X-MSTR-ProjectID': PROJECT } });
    return [JSON.stringify({ deleted: hit.name, status: res.status })];
  },
  copy: async ({ rest, session, args }) => {
    const [sourceId, name, folderId] = args;
    if (!folderId) throw new Error('copy needs <sourceId> <newName> <myReportsFolderId>');
    return [JSON.stringify(await rest.copyObject(session, { sourceId, type: 3, projectId: PROJECT, name, folderId }))];
  },
};

const main = async () => {
  const [cmd, ...args] = process.argv.slice(2);
  if (!commands[cmd]) throw new Error('usage: list <pattern> | inventory | folder | delete <id> | copy <id> <name> <folderId>');
  const env = readEnv();
  const prefix = process.env.LANE_PREFIX || 'QA_FORMAL_BACKTEST';
  const baseUrl = env.QA_ENV_TEC_L_1183620_LIBRARY_URL;
  const rest = libraryRest({ baseUrl, fetch });
  const login = await rest.login({ user: env[prefix + '_USER'], password: env[prefix + '_PASS'] });
  if (!login.ok) throw new Error('login failed: ' + login.status);
  try {
    console.log((await commands[cmd]({ base: apiBase(baseUrl), session: login.session, rest, args })).join('\n'));
  } finally {
    await rest.logout(login.session);
  }
};
main().catch((e) => { console.error(e.message); process.exit(1); });
