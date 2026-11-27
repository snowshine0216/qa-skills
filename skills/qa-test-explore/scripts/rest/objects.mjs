// Folders and objects of the exploration account over REST (I/O edge; `session` comes from restLogin).
// Each call sends the project header. Deletion goes only through deletionPlan on freshly re-read ancestors.
import { runFolderName, deletionPlan } from '../lib/runFolder.mjs';

export const RUNS_FOLDER = 'QA_EXPLORE_RUNS';
const PROFILE_FOLDER = 19;
const FOLDER = 8;
const REPORT = 3;
const enc = encodeURIComponent;

async function request({ session, projectId }, method, path, body) {
  return session.call(method, path, body, { 'X-MSTR-ProjectID': projectId });
}

function expectOk(res, what, okStatuses = [200]) {
  if (!okStatuses.includes(res.status)) throw new Error(`${what}: HTTP ${res.status}`);
  return res.json;
}

const row = ({ id, name, type, subtype, dateModified }) => ({ id, name, type, subtype, dateModified });

export async function listFolder({ session, projectId, folderId }) {
  const res = await request({ session, projectId }, 'GET', `api/folders/${enc(folderId)}`);
  return (expectOk(res, `list folder ${folderId}`) ?? []).map(row);
}

export async function myReportsId({ session, projectId }) {
  const res = await request({ session, projectId }, 'GET', `api/folders/preDefined/${PROFILE_FOLDER}`);
  const hit = (expectOk(res, 'profile folder') ?? []).find(item => item.type === FOLDER && item.name === 'My Reports');
  if (!hit) throw new Error('My Reports not found in the profile folder');
  return hit.id;
}

async function postFolder({ session, projectId }, { name, parent, description }) {
  const res = await request({ session, projectId }, 'POST', 'api/folders', { name, description, parent });
  return expectOk(res, `create folder ${name}`, [200, 201]).id;
}

const childFolder = (items, name) => items.find(item => item.type === FOLDER && item.name === name);

export async function ensureRunsFolder({ session, projectId, myReportsId: parent }) {
  const existing = childFolder(await listFolder({ session, projectId, folderId: parent }), RUNS_FOLDER);
  if (existing) return { id: existing.id, created: false };
  const description = 'qa-test-explore run folders (each deleted after its run)';
  return { id: await postFolder({ session, projectId }, { name: RUNS_FOLDER, parent, description }), created: true };
}

export async function createRunFolder({ session, projectId, parentId, runId }) {
  const name = runFolderName(runId);
  if (childFolder(await listFolder({ session, projectId, folderId: parentId }), name)) {
    throw new Error(`run folder ${name} already exists`);
  }
  const id = await postFolder({ session, projectId }, { name, parent: parentId, description: 'qa-test-explore run' });
  return { id, name };
}

export async function copyReport({ session, projectId, sourceId, name, folderId }) {
  const res = await request({ session, projectId }, 'POST', `api/objects/${enc(sourceId)}/copy?type=${REPORT}`, { name, folderId });
  const json = expectOk(res, `copy ${sourceId}`, [200, 201]);
  return { id: json.id, name: json.name };
}

export async function objectInfo({ session, projectId, id, type }) {
  const res = await request({ session, projectId }, 'GET', `api/objects/${enc(id)}?type=${type}`);
  const json = expectOk(res, `object ${id}`);
  const ancestors = (json.ancestors ?? []).map(({ id: ancestorId, name }) => ({ id: ancestorId, name }));
  return { id: json.id, name: json.name, type: json.type, ancestors, dateModified: json.dateModified, version: json.version };
}

export async function originalsSnapshot({ session, projectId, ids, type = REPORT }) {
  const one = async id => {
    const res = await request({ session, projectId }, 'GET', `api/objects/${enc(id)}?type=${type}`);
    if (res.status !== 200) return { id, missing: true, status: res.status };
    return { id, dateModified: res.json?.dateModified, version: res.json?.version };
  };
  return Promise.all(ids.map(one));
}

async function collectItems(ctx, folderId) {
  const children = await listFolder({ ...ctx, folderId });
  const nested = await Promise.all(children.filter(item => item.type === FOLDER).map(item => collectItems(ctx, item.id)));
  return [...children, ...nested.flat()];
}

const reread = (ctx, item) => objectInfo({ ...ctx, id: item.id, type: item.type }).catch(() => ({ id: item.id, type: item.type }));

async function deleteEach(ctx, targets) {
  const statuses = await targets.reduce(async (done, { id, type }) => {
    const list = await done;
    const res = await request(ctx, 'DELETE', `api/objects/${enc(id)}?type=${type}`);
    return [...list, { id, status: res.status }];
  }, Promise.resolve([]));
  return { deleted: statuses.filter(s => s.status === 204).map(s => s.id), failed: statuses.filter(s => s.status !== 204) };
}

async function folderIsUnderRuns(ctx, folderId, runsFolderId) {
  const info = await objectInfo({ ...ctx, id: folderId, type: FOLDER }).catch(() => null);
  return Boolean(info?.ancestors.some(ancestor => ancestor.id === runsFolderId));
}

async function deleteFolderIfEmpty(ctx, folderId) {
  if ((await listFolder({ ...ctx, folderId })).length) return false;
  return (await request(ctx, 'DELETE', `api/objects/${enc(folderId)}?type=${FOLDER}`)).status === 204;
}

export async function deleteRunFolder({ session, projectId, folderId, runsFolderId }) {
  const ctx = { session, projectId };
  if (!(await folderIsUnderRuns(ctx, folderId, runsFolderId))) {
    return { deleted: [], refused: [{ id: folderId, reason: 'run folder not under the runs folder' }], failed: [], folderDeleted: false };
  }
  const items = await Promise.all((await collectItems(ctx, folderId)).map(item => reread(ctx, item)));
  const plan = deletionPlan({ folderId, items });
  const { deleted, failed } = await deleteEach(ctx, plan.delete);
  const clean = plan.refuse.length === 0 && failed.length === 0;
  return { deleted, refused: plan.refuse, failed, folderDeleted: clean && (await deleteFolderIfEmpty(ctx, folderId)) };
}
