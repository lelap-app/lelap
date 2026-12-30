import { describe, expect, it } from 'vitest';

import { archiveWords, htmlToText, naturalCompare, parseDuration, searchWords } from '../src/text';

describe('parseDuration', () => {
  it('reads seconds, minutes and hours', () => {
    expect(parseDuration('808.54')).toBe(808_540);
    expect(parseDuration('13:28')).toBe(808_000);
    expect(parseDuration('07:25')).toBe(445_000);
    expect(parseDuration('1:02:03')).toBe(3_723_000);
    expect(parseDuration('9:08:25')).toBe(32_905_000);
    expect(parseDuration(90)).toBe(90_000);
  });

  it('rejects anything else', () => {
    expect(parseDuration('')).toBeUndefined();
    expect(parseDuration('about an hour')).toBeUndefined();
    expect(parseDuration('1:2:3:4')).toBeUndefined();
    expect(parseDuration(undefined)).toBeUndefined();
  });
});

describe('htmlToText', () => {
  it('keeps line breaks, drops tags and decodes entities', () => {
    expect(
      htmlToText(
        '<a href="x">LibriVox</a> recording.<br /> Read by A &amp; B&#39;s friend<p>Next</p>',
      ),
    ).toBe("LibriVox recording.\nRead by A & B's friend\n\nNext");
  });

  it('collapses whitespace and blank lines', () => {
    expect(htmlToText('  one \n\n\n\n two  ')).toBe('one\n\ntwo');
  });
});

describe('searchWords', () => {
  it('lowercases and keeps only letters and digits', () => {
    expect(searchWords('The Secret Garden')).toEqual(['the', 'secret', 'garden']);
    expect(searchWords('Brontë 1847')).toEqual(['brontë', '1847']);
  });

  it('strips Lucene syntax so input cannot widen the query', () => {
    expect(searchWords('title:x) OR (collection:* AND "a"~2^5 -NOT \\')).toEqual([
      'title',
      'or',
      'collection',
      'and',
      'not',
    ]);
    expect(searchWords('*:*')).toEqual([]);
  });

  it('drops one-letter words unless nothing else is left', () => {
    expect(searchWords("alice's adventures")).toEqual(['alice', 'adventures']);
    expect(searchWords('x')).toEqual(['x']);
  });
});

describe('archiveWords', () => {
  it('keeps the apostrophe inside a word, as archive.org indexes it', () => {
    expect(archiveWords("Alice's Adventures")).toEqual(["alice's", 'adventures']);
    expect(archiveWords('Gulliver’s travels, O’Brien')).toEqual([
      "gulliver's",
      'travels',
      "o'brien",
    ]);
  });

  it('never leaves an apostrophe at the edge of a word, which breaks the query', () => {
    expect(archiveWords("the grimms' 'tales'")).toEqual(['the', 'grimms', 'tales']);
    expect(archiveWords(`${'a'.repeat(39)}'s`)).toEqual(['a'.repeat(39)]);
    expect(archiveWords("*:* ' ''")).toEqual([]);
  });
});

describe('naturalCompare', () => {
  it('sorts numbers inside names by value', () => {
    expect(['part10.mp3', 'part2.mp3', 'part1.mp3'].sort(naturalCompare)).toEqual([
      'part1.mp3',
      'part2.mp3',
      'part10.mp3',
    ]);
  });
});

/** How long `work` takes. Reading is linear, so these take a few ms; the limit leaves room for CI. */
const msOf = (work: () => unknown): number => {
  const from = performance.now();
  work();
  return performance.now() - from;
};
const LIMIT_MS = 500;

describe('htmlToText on long text', () => {
  it.each([
    ['unclosed angle brackets', '<'.repeat(40_000)],
    ['brackets before the only line break', `${'<'.repeat(40_000)}<br>`],
    ['unclosed paragraphs', '<p '.repeat(20_000)],
    ['scripts that never end', '<script>'.repeat(30_000)],
    ['script tags that never close', `${'<script'.repeat(10_000)}>`],
  ])('reads %s in time', (_, html) => {
    expect(msOf(() => htmlToText(html))).toBeLessThan(LIMIT_MS);
  });

  it('drops scripts and styles with their content, and keeps text after a stray bracket', () => {
    expect(htmlToText('a<script type="x">1 < 2</SCRIPT>b<style>p{}</style>c')).toBe('abc');
    expect(htmlToText('<script>one</script>x<script>two')).toBe('xtwo');
    expect(htmlToText('<style>a</script>b</style>c')).toBe('c');
    expect(htmlToText('<b>5 < 6')).toBe('5 < 6');
  });
});
