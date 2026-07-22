import { describe, it, expect } from 'vitest'

import {
  normalizePrUrl,
  extractPrLinks,
  collectIssuePrLinks,
  collectAllPrLinks,
} from '../../lib/pr-impact/extract_pr_links.mjs';

describe('normalizePrUrl', () => {
  it('returns a canonical URL for a bare PR link', () => {
    expect(normalizePrUrl('https://github.com/mstr-kiai/web-dossier/pull/23694')).toBe(
      'https://github.com/mstr-kiai/web-dossier/pull/23694',
    );
  });

  it('strips a trailing slash, query string, and fragment', () => {
    expect(normalizePrUrl('https://github.com/o/r/pull/12/')).toBe('https://github.com/o/r/pull/12');
    expect(normalizePrUrl('https://github.com/o/r/pull/12?w=1')).toBe('https://github.com/o/r/pull/12');
    expect(normalizePrUrl('https://github.com/o/r/pull/12#discussion_r1')).toBe(
      'https://github.com/o/r/pull/12',
    );
  });

  it('drops a sub-path such as /files or /commits', () => {
    expect(normalizePrUrl('https://github.com/o/r/pull/12/files')).toBe('https://github.com/o/r/pull/12');
  });

  it('returns null for a non-PR URL', () => {
    expect(normalizePrUrl('https://github.com/o/r/issues/12')).toBeNull();
    expect(normalizePrUrl('not a url')).toBeNull();
  });
});

describe('extractPrLinks — ADF serialization boundary', () => {
  // This is the exact shape that produced the corrupted BCIN-8038 manifest: a Jira
  // comment body serialized with JSON.stringify, so the URL is followed immediately
  // by ADF punctuation with no whitespace to stop a greedy character class.
  const ADF_LINK_BODY =
    '{"content":[{"type":"paragraph","content":[{"type":"text","marks":[{"type":"link",' +
    '"attrs":{"href":"https://github.com/mstr-kiai/web-dossier/pull/23694"}}],' +
    '"text":"https://github.com/mstr-kiai/web-dossier/pull/23694"}]}]}';

  it('yields a clean URL from a URL embedded in an ADF link mark', () => {
    expect(extractPrLinks(ADF_LINK_BODY)).toEqual([
      'https://github.com/mstr-kiai/web-dossier/pull/23694',
    ]);
  });

  it('never emits a URL containing ADF serialization characters', () => {
    for (const url of extractPrLinks(ADF_LINK_BODY)) {
      expect(url).not.toMatch(/["{}\[\]]/);
    }
  });

  it('separates two distinct PRs adjacent in one ADF body', () => {
    const body =
      '{"text":"https://github.com/o/r/pull/23694"},{"text":"https://github.com/o/r/pull/23831"}';
    expect(extractPrLinks(body)).toEqual([
      'https://github.com/o/r/pull/23694',
      'https://github.com/o/r/pull/23831',
    ]);
  });

  it('still extracts from plain prose and markdown links', () => {
    expect(extractPrLinks('fixed in https://github.com/o/r/pull/7 thanks')).toEqual([
      'https://github.com/o/r/pull/7',
    ]);
    expect(extractPrLinks('see [the PR](https://github.com/o/r/pull/7)')).toEqual([
      'https://github.com/o/r/pull/7',
    ]);
  });

  it('handles owner and repo names containing dots, dashes, and underscores', () => {
    expect(extractPrLinks('https://github.com/my-org/my.repo_name/pull/9')).toEqual([
      'https://github.com/my-org/my.repo_name/pull/9',
    ]);
  });

  it('returns an empty array for empty or non-string input', () => {
    expect(extractPrLinks('')).toEqual([]);
    expect(extractPrLinks(null)).toEqual([]);
    expect(extractPrLinks(undefined)).toEqual([]);
  });
});

describe('deduplication across extraction sources', () => {
  it('yields one entry when the same URL appears in the description and a comment', () => {
    const issue = {
      key: 'BCIN-1',
      fields: {
        description: 'implemented in https://github.com/o/r/pull/23848',
        comment: {
          comments: [{ body: 'merged https://github.com/o/r/pull/23848' }],
        },
      },
    };
    expect(collectIssuePrLinks(issue)).toEqual(['https://github.com/o/r/pull/23848']);
  });

  it('dedupes the ADF-mark form against the bare form of the same URL', () => {
    // The href attribute and the visible text both carry the URL — the original bug
    // emitted these as two different strings, producing duplicate pr-N requests.
    const issue = {
      key: 'BCIN-2',
      fields: {
        description: '',
        comment: {
          comments: [
            {
              body:
                '{"marks":[{"type":"link","attrs":{"href":"https://github.com/o/r/pull/23848"}}],' +
                '"text":"https://github.com/o/r/pull/23848"}',
            },
          ],
        },
      },
    };
    expect(collectIssuePrLinks(issue)).toEqual(['https://github.com/o/r/pull/23848']);
  });

  it('dedupes case-insensitively on owner and repo while preserving first-seen casing', () => {
    const issue = {
      key: 'BCIN-3',
      fields: {
        description: 'https://github.com/MSTR-Kiai/Web-Dossier/pull/1',
        comment: { comments: [{ body: 'https://github.com/mstr-kiai/web-dossier/pull/1' }] },
      },
    };
    expect(collectIssuePrLinks(issue)).toEqual(['https://github.com/MSTR-Kiai/Web-Dossier/pull/1']);
  });

  it('dedupes the same URL found across two different issues', () => {
    const issues = [
      { key: 'BCIN-1', fields: { description: 'https://github.com/o/r/pull/5' } },
      { key: 'BCIN-2', fields: { description: 'https://github.com/o/r/pull/5/files' } },
    ];
    expect(collectAllPrLinks(issues)).toEqual(['https://github.com/o/r/pull/5']);
  });

  it('preserves distinct PRs and their first-seen order', () => {
    const issues = [
      { key: 'BCIN-1', fields: { description: 'https://github.com/o/r/pull/23694' } },
      {
        key: 'BCIN-2',
        fields: {
          description: 'https://github.com/o/r/pull/23848',
          comment: { comments: [{ body: 'https://github.com/o/r/pull/23694' }] },
        },
      },
    ];
    expect(collectAllPrLinks(issues)).toEqual([
      'https://github.com/o/r/pull/23694',
      'https://github.com/o/r/pull/23848',
    ]);
  });

  it('tolerates issues with an object-valued ADF description and missing comments', () => {
    const issues = [
      {
        key: 'BCIN-1',
        fields: {
          description: {
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    marks: [{ type: 'link', attrs: { href: 'https://github.com/o/r/pull/42' } }],
                    text: 'https://github.com/o/r/pull/42',
                  },
                ],
              },
            ],
          },
        },
      },
    ];
    expect(collectAllPrLinks(issues)).toEqual(['https://github.com/o/r/pull/42']);
  });

  it('returns an empty array when no issues carry PR links', () => {
    expect(collectAllPrLinks([{ key: 'X', fields: { description: 'no links here' } }])).toEqual([]);
    expect(collectAllPrLinks([])).toEqual([]);
  });
});
