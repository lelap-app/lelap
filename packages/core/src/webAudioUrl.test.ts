import { describe, expect, it } from 'vitest';

import { webAudioUrl } from './webAudioUrl';

describe('webAudioUrl', () => {
  it('reads a LibriVox feed’s episode from the host that allows CORS', () => {
    expect(
      webAudioUrl('https://www.archive.org/download/art_of_war_librivox/art_01%20a.mp3?x=1#t=2'),
    ).toBe('https://archive.org/download/art_of_war_librivox/art_01%20a.mp3?x=1#t=2');
  });

  it('leaves the kinds archive.org sends no CORS header for, which only play without effects', () => {
    for (const name of ['a.m4b', 'a.m4a', 'a.opus', 'a', 'a.mp3/b.m4b', 'a.m4b?name=b.mp3'])
      expect(webAudioUrl(`https://www.archive.org/download/x/${name}`)).toBe(
        `https://www.archive.org/download/x/${name}`,
      );
    for (const name of ['a.MP3', 'a.ogg', 'a.flac', 'a.wav?b=1'])
      expect(webAudioUrl(`https://www.archive.org/download/x/${name}`)).toBe(
        `https://archive.org/download/x/${name}`,
      );
  });

  it('leaves every other address as it is', () => {
    for (const url of [
      'https://archive.org/download/a/b.mp3',
      'http://www.archive.org/download/a/b.mp3',
      'https://www.archive.org/details/a',
      'https://www.archive.org/downloads/a.mp3',
      'https://www.archive.org:8443/download/a/b.mp3',
      'https://www.archive.org.example.com/download/a/b.mp3',
      'https://example.com/https://www.archive.org/download/a/b.mp3',
      'https://user@www.archive.org/download/a/b.mp3',
      'file://downloads/a/b.mp3',
      '',
    ])
      expect(webAudioUrl(url)).toBe(url);
  });
});
