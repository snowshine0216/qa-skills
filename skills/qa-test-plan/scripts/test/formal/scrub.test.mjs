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
});

describe('slug', () => {
  it('keeps a folder-safe name', () => {
    expect(slug('Subtotals with Banding / M2?x=1')).toBe('Subtotals-with-Banding-M2-x-1');
    expect(slug('RPT_BOMBADIL_M2_20261124')).toBe('RPT_BOMBADIL_M2_20261124');
  });
});
