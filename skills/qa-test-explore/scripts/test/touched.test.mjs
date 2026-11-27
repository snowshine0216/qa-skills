import { describe, it, expect } from 'vitest';
import { objectIdsFromUrls, touchedOutside } from '../lib/touched.mjs';

const APP = 'A'.repeat(32);
const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const ID1 = 'FA055E5B408A9A7ABA47C6A001E8D72C';
const ID2 = '5c158b2449d326b59fdc3ea8953e8888';
const LIB = 'https://host/MicroStrategyLibrary';

describe('objectIdsFromUrls', () => {
  it('reads the object id from editor and consumption URLs, not the project id', () => {
    const urls = [
      `${LIB}/app/config/${APP}/${PROJECT}/${ID1}/K53--K46/edit`,
      `${LIB}/app/${PROJECT}/${ID2}`,
    ];
    expect(objectIdsFromUrls(urls)).toEqual([ID1, ID2.toUpperCase()]);
  });
  it('lists each id once', () => {
    expect(objectIdsFromUrls([`${LIB}/app/${PROJECT}/${ID1}/edit`, `${LIB}/app/${PROJECT}/${ID1}`])).toEqual([ID1]);
  });
  it('ignores URLs with no object id', () => {
    expect(objectIdsFromUrls([`${LIB}/app`, `${LIB}/app/config/${APP}`, `${LIB}/auth/login.jsp`, '', undefined])).toEqual([]);
  });
  it('ignores the app id of a config URL with only a project', () => {
    expect(objectIdsFromUrls([`${LIB}/app/config/${APP}/${PROJECT}`])).toEqual([]);
  });
});

describe('touchedOutside', () => {
  it('lists touched ids that are not in the run folder', () => {
    expect(touchedOutside({ touched: [ID1, 'C'.repeat(32)], runFolderIds: ['c'.repeat(32)] })).toEqual([ID1]);
  });
  it('is empty when every touched id is a run copy', () => {
    expect(touchedOutside({ touched: [ID1], runFolderIds: [ID1] })).toEqual([]);
  });
  it('lists each id once', () => {
    expect(touchedOutside({ touched: [ID1, ID1.toLowerCase()], runFolderIds: [] })).toEqual([ID1]);
  });
});
