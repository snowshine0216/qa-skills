// T3.5 fixture helper for the dedicated lane (QA_FORMAL_BACKTEST_* in ENV_FILE, never argv, never printed).
//   node lane-fixture.mjs list <namePattern>        Tutorial reports matching a name (id, subtype, name, path)
//   node lane-fixture.mjs inventory                 the lane's My Reports (id type name dateModified), sorted
//   node lane-fixture.mjs copy <sourceId> <newName>  copy a report into the lane's My Reports (never edits the source)
// LANE_PREFIX overrides the account prefix (default QA_FORMAL_BACKTEST).
import { readEnv } from './rest.mjs';
import { apiBase, libraryRest } from '../../../../skills/automation-review/scripts/lib/hand/setup/rest.mjs';

const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const MY_REPORTS = 20; // EnumDSSXMLFolderNames.DssXmlFolderNameProfileReports

const getJson = async (base, session, path) => {
  const res = await fetch(base + path, { headers: { 'X-MSTR-AuthToken': session.token, Cookie: session.cookie, 'X-MSTR-ProjectID': PROJECT } });
  if (!res.ok) throw new Error('GET ' + path.split('?')[0] + ' -> ' + res.status);
  return res.json();
};
const preDefinedId = async (base, session) => {
  const res = await fetch(base + 'api/folders/preDefined/' + MY_REPORTS + '?limit=1', { headers: { 'X-MSTR-AuthToken': session.token, Cookie: session.cookie, 'X-MSTR-ProjectID': PROJECT } });
  if (!res.ok) throw new Error('My Reports lookup -> ' + res.status);
  const items = await res.json();
  if (items.length) return items[0].ancestors?.at(-1)?.id || null;
  return null;
};

const commands = {
  list: async ({ base, session, args }) => {
    const name = args[0] ? '&name=' + encodeURIComponent(args[0]) + '&pattern=4' : '';
    const r = await getJson(base, session, 'api/searches/results?type=3&limit=300&getAncestors=true' + name);
    return r.result.map((o) => [o.id, o.subtype, o.name, (o.ancestors || []).map((a) => a.name).join('/')].join('\t'));
  },
  inventory: async ({ base, session }) => {
    const r = await getJson(base, session, 'api/folders/preDefined/' + MY_REPORTS);
    return r.map((o) => [o.id, o.type, o.name, o.dateModified].join(' ')).sort();
  },
  folder: async ({ base, session }) => [JSON.stringify(await getJson(base, session, 'api/folders/preDefined/' + MY_REPORTS + '?limit=1'))],
  copy: async ({ rest, session, args }) => {
    const [sourceId, name, folderId] = args;
    if (!folderId) throw new Error('copy needs <sourceId> <newName> <myReportsFolderId>');
    return [JSON.stringify(await rest.copyObject(session, { sourceId, type: 3, projectId: PROJECT, name, folderId }))];
  },
};

const main = async () => {
  const [cmd, ...args] = process.argv.slice(2);
  if (!commands[cmd]) throw new Error('usage: list <pattern> | inventory | folder | copy <id> <name> <folderId>');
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
