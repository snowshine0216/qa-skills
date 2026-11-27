import { describe, it, expect } from 'vitest';
import { restLogin } from '../rest/session.mjs';
import {
  myReportsId, listFolder, ensureRunsFolder, createRunFolder, copyReport, objectInfo, originalsSnapshot, deleteRunFolder,
} from '../rest/objects.mjs';

const LIB = 'https://host/MicroStrategyLibrary/';
const P = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const PATH = [{ id: 'ROOT' }, { id: 'MR' }, { id: 'RUNS' }];

function fakeResponse({ status = 200, json } = {}) {
  return {
    status,
    headers: { get: name => (name === 'x-mstr-authtoken' ? 'TOKEN' : null), getSetCookie: () => [] },
    text: async () => (json === undefined ? '' : JSON.stringify(json)),
  };
}

// A fake Library: `table` maps "METHOD path" to a response spec or a function of the call count.
async function connect(table) {
  const calls = [];
  const counts = {};
  const fetch = async (url, init = {}) => {
    const key = `${init.method} ${url.slice(LIB.length)}`;
    calls.push({ key, headers: init.headers, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    if (key === 'POST api/auth/login') return fakeResponse({ status: 204 });
    counts[key] = (counts[key] ?? 0) + 1;
    const answer = table[key];
    return fakeResponse(typeof answer === 'function' ? answer(counts[key]) : answer ?? { status: 404 });
  };
  const session = await restLogin({ fetch, lib: LIB, username: 'u', password: '' });
  return { session, calls: () => calls.slice(1) };
}

describe('folders', () => {
  it('finds My Reports in the profile folder, with the project header', async () => {
    const { session, calls } = await connect({ 'GET api/folders/preDefined/19': { json: [{ id: 'X', name: 'My Answers', type: 8 }, { id: 'MR', name: 'My Reports', type: 8 }] } });
    expect(await myReportsId({ session, projectId: P })).toBe('MR');
    expect(calls()[0].headers['X-MSTR-ProjectID']).toBe(P);
  });
  it('throws when My Reports is missing', async () => {
    const { session } = await connect({ 'GET api/folders/preDefined/19': { json: [] } });
    await expect(myReportsId({ session, projectId: P })).rejects.toThrow(/My Reports/);
  });
  it('lists a folder as plain rows', async () => {
    const row = { id: 'A', name: 'a', type: 3, subtype: 768, dateModified: 'd', extra: 1 };
    const { session } = await connect({ 'GET api/folders/F': { json: [row] } });
    expect(await listFolder({ session, projectId: P, folderId: 'F' })).toEqual([{ id: 'A', name: 'a', type: 3, subtype: 768, dateModified: 'd' }]);
  });
  it('throws on a folder listing error', async () => {
    const { session } = await connect({ 'GET api/folders/F': { status: 403 } });
    await expect(listFolder({ session, projectId: P, folderId: 'F' })).rejects.toThrow('list folder F: HTTP 403');
  });
  it('reuses QA_EXPLORE_RUNS under My Reports', async () => {
    const { session, calls } = await connect({ 'GET api/folders/MR': { json: [{ id: 'RUNS', name: 'QA_EXPLORE_RUNS', type: 8 }] } });
    expect(await ensureRunsFolder({ session, projectId: P, myReportsId: 'MR' })).toEqual({ id: 'RUNS', created: false });
    expect(calls().map(call => call.key)).toEqual(['GET api/folders/MR']);
  });
  it('creates QA_EXPLORE_RUNS when missing', async () => {
    const { session, calls } = await connect({ 'GET api/folders/MR': { json: [] }, 'POST api/folders': { status: 201, json: { id: 'RUNS' } } });
    expect(await ensureRunsFolder({ session, projectId: P, myReportsId: 'MR' })).toEqual({ id: 'RUNS', created: true });
    expect(calls()[1].body).toMatchObject({ name: 'QA_EXPLORE_RUNS', parent: 'MR' });
  });
  it('creates the run folder under the runs folder', async () => {
    const { session, calls } = await connect({ 'GET api/folders/RUNS': { json: [] }, 'POST api/folders': { json: { id: 'RUN' } } });
    expect(await createRunFolder({ session, projectId: P, parentId: 'RUNS', runId: '20261127-1015' })).toEqual({ id: 'RUN', name: '20261127-1015' });
    expect(calls()[1].body).toMatchObject({ name: '20261127-1015', parent: 'RUNS' });
  });
  it('refuses to reuse an existing run folder', async () => {
    const { session } = await connect({ 'GET api/folders/RUNS': { json: [{ id: 'OLD', name: 'r1', type: 8 }] } });
    await expect(createRunFolder({ session, projectId: P, parentId: 'RUNS', runId: 'r1' })).rejects.toThrow(/already exists/);
  });
});

describe('objects', () => {
  it('copies a report into a folder', async () => {
    const { session, calls } = await connect({ 'POST api/objects/SRC/copy?type=3': { status: 201, json: { id: 'C1', name: 'n' } } });
    expect(await copyReport({ session, projectId: P, sourceId: 'SRC', name: 'n', folderId: 'RUN' })).toEqual({ id: 'C1', name: 'n' });
    expect(calls()[0].body).toEqual({ name: 'n', folderId: 'RUN' });
  });
  it('throws when the copy fails', async () => {
    const { session } = await connect({ 'POST api/objects/SRC/copy?type=3': { status: 400 } });
    await expect(copyReport({ session, projectId: P, sourceId: 'SRC', name: 'n', folderId: 'RUN' })).rejects.toThrow('copy SRC: HTTP 400');
  });
  it('reads object info with ancestors', async () => {
    const json = { id: 'A', name: 'a', type: 3, ancestors: [{ id: 'RUN', name: 'r', level: 1 }], dateModified: 'd', version: 'v', owner: {} };
    const { session } = await connect({ 'GET api/objects/A?type=3': { json } });
    expect(await objectInfo({ session, projectId: P, id: 'A', type: 3 })).toEqual({ id: 'A', name: 'a', type: 3, ancestors: [{ id: 'RUN', name: 'r' }], dateModified: 'd', version: 'v' });
  });
  it('snapshots the originals, marking a missing one', async () => {
    const { session } = await connect({ 'GET api/objects/A?type=3': { json: { id: 'A', dateModified: 'd', version: 'v' } } });
    expect(await originalsSnapshot({ session, projectId: P, ids: ['A', 'B'] })).toEqual([
      { id: 'A', dateModified: 'd', version: 'v' },
      { id: 'B', missing: true, status: 404 },
    ]);
  });
});

describe('deleteRunFolder', () => {
  const runInfo = { id: 'RUN', name: 'r', type: 8, ancestors: PATH };
  const under = (id, type, extra = []) => ({ json: { id, name: id, type, ancestors: [...PATH, { id: 'RUN' }, ...extra] } });

  it('deletes everything under the run folder, deepest first, then the empty folder', async () => {
    const { session, calls } = await connect({
      'GET api/objects/RUN?type=8': { json: runInfo },
      'GET api/folders/RUN': n => (n === 1 ? { json: [{ id: 'A', type: 3 }, { id: 'S', type: 8 }] } : { json: [] }),
      'GET api/folders/S': { json: [{ id: 'B', type: 3 }] },
      'GET api/objects/A?type=3': under('A', 3),
      'GET api/objects/S?type=8': under('S', 8),
      'GET api/objects/B?type=3': under('B', 3, [{ id: 'S' }]),
      'DELETE api/objects/A?type=3': { status: 204 },
      'DELETE api/objects/S?type=8': { status: 204 },
      'DELETE api/objects/B?type=3': { status: 204 },
      'DELETE api/objects/RUN?type=8': { status: 204 },
    });
    const result = await deleteRunFolder({ session, projectId: P, folderId: 'RUN', runsFolderId: 'RUNS' });
    expect(result).toEqual({ deleted: ['B', 'A', 'S'], refused: [], failed: [], folderDeleted: true });
    expect(calls().filter(call => call.key.startsWith('DELETE')).map(call => call.key)).toEqual([
      'DELETE api/objects/B?type=3', 'DELETE api/objects/A?type=3', 'DELETE api/objects/S?type=8', 'DELETE api/objects/RUN?type=8',
    ]);
  });
  it('refuses an item whose re-read ancestors leave the run folder, and keeps the folder', async () => {
    const { session, calls } = await connect({
      'GET api/objects/RUN?type=8': { json: runInfo },
      'GET api/folders/RUN': { json: [{ id: 'X', type: 3 }] },
      'GET api/objects/X?type=3': { json: { id: 'X', type: 3, ancestors: [{ id: 'ELSEWHERE' }] } },
    });
    const result = await deleteRunFolder({ session, projectId: P, folderId: 'RUN', runsFolderId: 'RUNS' });
    expect(result).toEqual({ deleted: [], refused: [{ id: 'X', reason: 'not under the run folder' }], failed: [], folderDeleted: false });
    expect(calls().some(call => call.key.startsWith('DELETE'))).toBe(false);
  });
  it('touches nothing when the run folder is not under the runs folder', async () => {
    const { session, calls } = await connect({ 'GET api/objects/RUN?type=8': { json: { ...runInfo, ancestors: [{ id: 'MR' }] } } });
    const result = await deleteRunFolder({ session, projectId: P, folderId: 'RUN', runsFolderId: 'RUNS' });
    expect(result).toEqual({ deleted: [], refused: [{ id: 'RUN', reason: 'run folder not under the runs folder' }], failed: [], folderDeleted: false });
    expect(calls().map(call => call.key)).toEqual(['GET api/objects/RUN?type=8']);
  });
  it('records a failed delete and keeps the folder', async () => {
    const { session } = await connect({
      'GET api/objects/RUN?type=8': { json: runInfo },
      'GET api/folders/RUN': { json: [{ id: 'A', type: 3 }] },
      'GET api/objects/A?type=3': under('A', 3),
      'DELETE api/objects/A?type=3': { status: 403 },
    });
    const result = await deleteRunFolder({ session, projectId: P, folderId: 'RUN', runsFolderId: 'RUNS' });
    expect(result).toEqual({ deleted: [], refused: [], failed: [{ id: 'A', status: 403 }], folderDeleted: false });
  });
});
