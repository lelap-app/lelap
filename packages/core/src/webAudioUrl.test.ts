import { describe, expect, it } from 'vitest';

import { corsKey, webAudioUrl, webCoverUrl } from './webAudioUrl';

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

describe('webCoverUrl', () => {
  it('reads a LibriVox feed’s cover from the host that allows CORS', () => {
    expect(
      webCoverUrl('https://www.archive.org/download/LibrivoxCdCoverArt12/Deuteronomy_ASV_1110.jpg'),
    ).toBe('https://archive.org/download/LibrivoxCdCoverArt12/Deuteronomy_ASV_1110.jpg');
    for (const name of ['a.JPEG', 'a.png?x=1'])
      expect(webCoverUrl(`https://www.archive.org/download/x/${name}`)).toBe(
        `https://archive.org/download/x/${name}`,
      );
  });

  it('leaves every other address as it is', () => {
    for (const url of [
      'https://archive.org/download/a/b.jpg',
      'https://www.archive.org/download/a/b.mp3',
      'https://www.archive.org/services/img/a',
      'https://www.archive.org.example.com/download/a/b.jpg',
      'https://example.com/cover.jpg',
    ])
      expect(webCoverUrl(url)).toBe(url);
  });
});

describe('corsKey', () => {
  const key = (url: string) => corsKey(new URL(url));

  it('shares an answer between files of one kind on one host', () => {
    expect(key('https://archive.org/download/a/01.mp3')).toBe(
      key('https://archive.org/download/b/02.MP3?x=1#t=2'),
    );
  });

  it('asks again for another kind, another host, and a name without a kind', () => {
    const urls = [
      'https://archive.org/download/a/a.mp3',
      'https://archive.org/download/a/a.m4b',
      'https://archive.org/download/a/a.opus',
      'https://archive.org/download/a/stream',
      'https://www.archive.org/download/a/a.mp3',
      'http://archive.org/download/a/a.mp3',
    ];
    expect(new Set(urls.map(key)).size).toBe(urls.length);
  });
});
