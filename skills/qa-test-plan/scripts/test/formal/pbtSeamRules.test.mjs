// pbt/seamRules.ts (round 2, owner decision b): the one-shot network seams on the page's own template-update request
// (PUT api/model/reports/<id>, seen for a report-mode "x" on 2026-11-26) and the request log the properties read.
import { describe, expect, it } from 'vitest';
import {
  arm, editRequests, emptyNet, isTemplateUpdate, maskPath, onRequest, onResponse, seamOf,
} from '../../../../../docs/plans/2026-11-25-formal-integration/pbt/seamRules.ts';

const ID = '2077EB09EB4C62C849138E958B2DCC89';
const PUT_URL = `https://h.example/MicroStrategyLibrary/api/model/reports/${ID}?showExpressionAs=tree`;
const MANIP = `https://h.example/MicroStrategyLibrary/api/documents/${ID}/instances/${ID}/manipulations`;

describe('isTemplateUpdate and maskPath', () => {
  it('matches only PUT api/model/reports/<id>, with or without a query', () => {
    expect(isTemplateUpdate('PUT', PUT_URL)).toBe(true);
    expect(isTemplateUpdate('put', `/MicroStrategyLibrary/api/model/reports/${ID}`)).toBe(true);
    expect(isTemplateUpdate('GET', PUT_URL)).toBe(false);
    expect(isTemplateUpdate('PUT', `/MicroStrategyLibrary/api/model/reports/${ID}/instances`)).toBe(false);
    expect(isTemplateUpdate('POST', MANIP)).toBe(false);
  });

  it('drops the origin and query and masks object ids', () => {
    expect(maskPath(PUT_URL)).toBe('/MicroStrategyLibrary/api/model/reports/<id>');
  });
});

describe('seamOf', () => {
  it('builds the two failure modes and a slow hold clamped to 3-8 s', () => {
    expect(seamOf('failTemplateUpdate', 'http500', 0, 5)).toEqual({ kind: 'failTemplateUpdate', mode: 'http500', holdMs: 0, armedAt: 5 });
    expect(seamOf('failTemplateUpdate', 'network', 9, 5).mode).toBe('network');
    expect(seamOf('slowTemplateUpdate', 'hold', 1000, 5)).toEqual({ kind: 'slowTemplateUpdate', mode: 'hold', holdMs: 3000, armedAt: 5 });
    expect(seamOf('slowTemplateUpdate', 'hold', 60000, 5).holdMs).toBe(8000);
  });

  it('refuses an unknown kind or a mode that does not belong to it', () => {
    expect(seamOf('saveAs', 'hold', 0, 5)).toBeNull();
    expect(seamOf('failTemplateUpdate', 'hold', 0, 5)).toBeNull();
    expect(seamOf('slowTemplateUpdate', 'network', 3000, 5)).toBeNull();
  });
});

describe('arm, onRequest, onResponse', () => {
  const seam = seamOf('failTemplateUpdate', 'network', 0, 100);

  it('arms once and logs it; a second arming while armed is ignored and logged', () => {
    const one = arm(emptyNet(), seam);
    expect(one.armed).toEqual(seam);
    expect(one.log).toEqual([{ type: 'armed', at: 100, kind: 'failTemplateUpdate', mode: 'network', holdMs: 0 }]);
    const two = arm(one, seamOf('slowTemplateUpdate', 'hold', 5000, 200));
    expect(two.armed).toEqual(seam);
    expect(two.log[1]).toMatchObject({ type: 'ignored', at: 200, kind: 'slowTemplateUpdate' });
  });

  it('the next template update takes the seam (one shot) and the log names the request it hit', () => {
    const armed = arm(emptyNet(), seam);
    const [afterOther, none] = onRequest(armed, 'POST', MANIP, 150);
    expect(none).toBeNull();
    expect(afterOther.armed).toEqual(seam);
    const [hit, taken] = onRequest(afterOther, 'PUT', PUT_URL, 160);
    expect(taken).toEqual(seam);
    expect(hit.armed).toBeNull();
    expect(hit.log[1]).toEqual({ type: 'hit', at: 160, kind: 'failTemplateUpdate', mode: 'network', holdMs: 0, method: 'PUT', path: '/MicroStrategyLibrary/api/model/reports/<id>' });
    expect(hit.requests.map((r) => [r.id, r.seam])).toEqual([[1, null], [2, 'failTemplateUpdate/network']]);
    const [again, next] = onRequest(hit, 'PUT', PUT_URL, 170);
    expect(next).toBeNull();
    expect(again.requests[2].seam).toBeNull();
    expect(armed.requests).toEqual([]);
  });

  it('records the response status by request id; the log keeps the last 40 requests', () => {
    const [s1] = onRequest(emptyNet(), 'PUT', PUT_URL, 1);
    expect(onResponse(s1, 1, 200).requests[0].status).toBe(200);
    expect(onResponse(s1, 9, 200)).toEqual(s1);
    const many = Array.from({ length: 45 }).reduce((s, _, k) => onRequest(s, 'POST', MANIP, k)[0], emptyNet());
    expect(many.requests).toHaveLength(40);
    expect(many.requests[39].id).toBe(45);
  });
});

describe('editRequests', () => {
  it('lists the page\'s edit requests (not GET, not analytics or object search) started at or after a time', () => {
    const steps = [['GET', PUT_URL, 1], ['PUT', PUT_URL, 2], ['POST', MANIP, 3], ['POST', 'https://h/MicroStrategyLibrary/api/pendo/metadata', 4],
      ['POST', 'https://h/MicroStrategyLibrary/api/metadataSearches/results', 5], ['POST', MANIP, 0]];
    const net = steps.reduce((s, [m, u, t]) => onRequest(s, m, u, t)[0], emptyNet());
    expect(editRequests(net.requests, 2).map((r) => r.at)).toEqual([2, 3]);
  });
});
