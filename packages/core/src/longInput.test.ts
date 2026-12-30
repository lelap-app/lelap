// Text from feeds, tags and add-ons is read in time that grows with its length, never its square.
import { describe, expect, it } from 'vitest';

import { normalizeManifestUrl } from './addons/client';
import { classifyError } from './diagnostics/classify';
import { parseSeries } from './library/seriesNames';
import { parseSri } from './podcasts/integrity';
import { parseTranscript } from './podcasts/podcasting';
import { htmlToText } from './podcasts/xml';
import { replayGainDb } from './webLoudness';

const N = 40_000;
const spaces = ' '.repeat(N);
const cue = (text: string) => `00:01.000 --> 00:02.000\n${text}`;
// A few ms each when linear, seconds before; the limit leaves room for a busy CI.
const LIMIT_MS = 500;

const CASES: [string, () => unknown][] = [
  ['a description of unclosed brackets', () => htmlToText('<'.repeat(N))],
  ['a description with one break', () => htmlToText(`${'<'.repeat(N)}<br>`)],
  ['a description of unclosed breaks', () => htmlToText('<br '.repeat(N / 4))],
  [
    'a transcript of unclosed voice tags',
    () => parseTranscript(cue('<v '.repeat(N / 3)), 'text/vtt'),
  ],
  ['brackets before a voice tag', () => parseTranscript(cue(`${'<'.repeat(N)}<v A>`), 'text/vtt')],
  ['a voice tag of spaces', () => parseTranscript(cue(`<v${spaces}`), 'text/vtt')],
  [
    'voice tags with classes only',
    () => parseTranscript(cue(`${'<v.'.repeat(N / 3)}>`), 'text/vtt'),
  ],
  ['an integrity value of padding', () => parseSri(`sha256-${'='.repeat(N)}a`)],
  ['a series name with a gap', () => parseSeries(`Dune${spaces}x #1`)],
  ['a series position with a gap', () => parseSeries(`#a${spaces}b`)],
  ['a series of many commas', () => parseSeries(`${'a,'.repeat(N / 2)}b #1`)],
  ['a gain tag with a gap', () => replayGainDb([['REPLAYGAIN_ALBUM_GAIN', `0${spaces}x`]])],
  ['an error message with a gap', () => classifyError(new Error(`HTTP${spaces}`))],
  ['an address of slashes', () => normalizeManifestUrl(`https://a.example${'/'.repeat(N)}x`)],
  ['an address with a late space', () => normalizeManifestUrl(`https://${'a'.repeat(N)} b`)],
  ['an address of number signs', () => normalizeManifestUrl(`a.example${'#'.repeat(N)}\nx`)],
  [
    'a speaker with a gap',
    () => parseTranscript(cue(`A:${'\u00a0'.repeat(N)}x&#10;y`), 'text/vtt'),
  ],
];

describe('long input', () => {
  it.each(CASES)('reads %s in time', (_, read) => {
    const from = performance.now();
    read();
    expect(performance.now() - from).toBeLessThan(LIMIT_MS);
  });
});
