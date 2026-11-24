// What a record may say about a path or a free-text value: no local home path, no query string, no credential.
import { describe, expect, it } from 'vitest';
import { recordPath, scrubText, slug } from '../../lib/formal/scrub.mjs';

describe('recordPath', () => {
  const root = '/Users/someone/qa-skills';
  it('is relative to the main checkout inside it', () => {
    expect(recordPath('/Users/someone/qa-skills/output/qa-test-plan/DEMO-1', root)).toBe('output/qa-test-plan/DEMO-1');
  });

  it('is null outside it, so no local path leaks', () => {
    expect(recordPath('/Users/someone/elsewhere/plan', root)).toBeNull();
    expect(recordPath('/tmp/plan', root)).toBeNull();
  });

  it('is null for no path or the root itself', () => {
    expect(recordPath(null, root)).toBeNull();
    expect(recordPath(root, root)).toBeNull();
  });
});

describe('scrubText', () => {
  const home = '/Users/someone';
  it('drops URL query strings and fragments', () => {
    expect(scrubText('see https://host.example/app/r?token=abc123&x=1#frag now', { home }))
      .toBe('see https://host.example/app/r now');
  });

  it('replaces the home folder', () => {
    expect(scrubText('at /Users/someone/qa-skills/out/run.bin', { home })).toBe('at ~/qa-skills/out/run.bin');
  });

  it('drops credential-looking pairs', () => {
    expect(scrubText('failed: password=hunter2 cookie: SESSION=xyz; token=abc', { home })).toBe('failed: password=<redacted> cookie: <redacted> token=<redacted>');
  });

  it('keeps null as null', () => {
    expect(scrubText(null, { home })).toBeNull();
  });

  it('redacts a JSON-quoted key and its quoted value, keeping the other keys', () => {
    expect(scrubText('body {"password":"x1y2","user":"bob"}')).toBe('body {"password":"<redacted>","user":"bob"}');
    expect(scrubText("{'token': 'abc def'}")).toBe("{'token':'<redacted>'}");
  });

  it('redacts a quoted value with a space in it', () => {
    const out = scrubText('login passwd = "hunter 2" then retry');
    expect(out).not.toContain('hunter');
    expect(out).toBe('login passwd="<redacted>" then retry');
  });

  it('redacts an Authorization header with a scheme', () => {
    expect(scrubText('sent Authorization: Bearer eyJhbGciOi.abc.def to host')).toBe('sent Authorization: <redacted> to host');
    expect(scrubText('authorization=Basic dXNlcjpwYXNz;')).toBe('authorization=<redacted>;');
  });

  it('drops URL userinfo', () => {
    expect(scrubText('GET https://u:p4ss@host.example/app failed')).toBe('GET https://host.example/app failed');
    expect(scrubText('ws://token@h:8080/x')).toBe('ws://h:8080/x');
  });

  it.each([
    ['authtoken=abc123', 'authtoken=<redacted>'],
    ['identityToken: abc123', 'identityToken:<redacted>'],
    ['JSESSIONID=abc123', 'JSESSIONID=<redacted>'],
    ['X-MSTR-AuthToken: abc123', 'X-MSTR-AuthToken:<redacted>'],
    ['mstrSessionId=abc123', 'mstrSessionId=<redacted>'],
  ])('redacts a credential name with no word boundary: %s', (input, expected) => {
    expect(scrubText(input)).toBe(expected);
  });

  it('replaces any local home folder, not only the given one', () => {
    expect(scrubText('at /Users/other/x and /home/ci/y')).toBe('at ~/x and ~/y');
    expect(scrubText('see https://host.example/home/page')).toBe('see https://host.example/home/page');
  });

  it('is stable when run twice', () => {
    const once = scrubText('{"password":"x"} Authorization: Bearer t passwd = "a b" https://u:p@h/x?y=1');
    expect(scrubText(once)).toBe(once);
  });
});

describe('slug', () => {
  it('keeps a folder-safe name', () => {
    expect(slug('Subtotals with Banding / M2?x=1')).toBe('Subtotals-with-Banding-M2-x-1');
    expect(slug('RPT_BOMBADIL_M2_20261124')).toBe('RPT_BOMBADIL_M2_20261124');
  });
});
