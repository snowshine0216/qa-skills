// D6 measurement helper (plan tasks M1–M3): REST list / copy / inventory for the lane account.
// Credentials are read from ENV_FILE (never argv) and never printed. Usage:
//   ENV_FILE=<main-root>/.env node rest-fixture.mjs list [namePattern]
//   ENV_FILE=<main-root>/.env node rest-fixture.mjs inventory
//   ENV_FILE=<main-root>/.env node rest-fixture.mjs copy <sourceReportId> <newName>
import fs from 'node:fs';
import { libraryRest, apiBase } from '../../../../skills/automation-review/scripts/lib/hand/setup/rest.mjs';

const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const SPIKE_COPY = '53005F18DD405C6586933FAE9CEABB86';

const readEnv = (path) => Object.fromEntries(fs.readFileSync(path, 'utf8').split('\n')
  .filter((l) => /^[A-Z0-9_]+=/.test(l))
  .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));

const getJson = async (base, session, path) => {
  const res = await fetch(base + path, { headers: { 'X-MSTR-AuthToken': session.token, Cookie: session.cookie, 'X-MSTR-ProjectID': PROJECT } });
  if (!res.ok) throw new Error(`GET ${path.split('?')[0]} -> ${res.status}`);
  return res.json();
};

const myReportsFolderId = async (base, session) => {
  const obj = await getJson(base, session, `api/objects/${SPIKE_COPY}?type=3`);
  return obj.ancestors.at(-1).id;
};

const commands = {
  list: async ({ base, session, args }) => {
    const name = args[0] ? `&name=${encodeURIComponent(args[0])}&pattern=4` : '';
    const r = await getJson(base, session, `api/searches/results?type=3&limit=300&getAncestors=true${name}`);
    return r.result.map((o) => [o.id, o.subtype, o.name, (o.ancestors || []).map((a) => a.name).join('/')].join('\t'));
  },
  inventory: async ({ base, session }) => {
    const folder = await myReportsFolderId(base, session);
    const r = await getJson(base, session, `api/folders/${folder}`);
    return r.map((o) => [o.id, o.type, o.name, o.dateModified].join(' ')).sort();
  },
  copy: async ({ base, session, rest, args }) => {
    const [sourceId, name] = args;
    const folderId = await myReportsFolderId(base, session);
    const r = await rest.copyObject(session, { sourceId, type: 3, projectId: PROJECT, name, folderId });
    return [JSON.stringify(r)];
  },
};

const main = async () => {
  const [cmd, ...args] = process.argv.slice(2);
  if (!commands[cmd]) throw new Error('usage: list [pattern] | inventory | copy <id> <name>');
  const env = readEnv(process.env.ENV_FILE);
  const baseUrl = env.QA_ENV_TEC_L_1183620_LIBRARY_URL;
  const rest = libraryRest({ baseUrl, fetch });
  const login = await rest.login({ user: env.QA_LANE_1_USER, password: env.QA_LANE_1_PASS });
  if (!login.ok) throw new Error(login.status);
  try {
    const lines = await commands[cmd]({ base: apiBase(baseUrl), session: login.session, rest, args });
    console.log(lines.join('\n'));
  } finally {
    await rest.logout(login.session);
  }
};

main().catch((e) => { console.error(e.message); process.exit(1); });
