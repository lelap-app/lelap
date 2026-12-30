// What /compare/ says about each player. Every answer is read in the app's own documentation, store
// page or source code (listed in APPS) between the two dates in CHECKED, never from memory. Where
// those are silent a user's review may answer; a `no` can also mean that we found no sign of it.

/** The first and the last day the answers were read. Move both when all of them are read again. */
export const CHECKED = { from: '2026-12-30', to: '2026-12-30' };

/** The apps, in the table's order. TypeScript then asks for a new app's answer in every row. */
export const APP_IDS = [
  'lelap',
  'smart',
  'voice',
  'listen',
  'audiobookshelf',
  'bookplayer',
  'prologue',
] as const;
export type AppId = (typeof APP_IDS)[number];

export interface ComparedApp {
  name: string;
  /** Pages the answers were read on. Lelap's own are its source code. */
  sources: { label: string; url: string }[];
}

/**
 * `yes` and `no` show a tick or a cross, with an optional note such as “Android only”. `words` is an
 * answer that is neither, such as a price. `unknown` is for what the sources don't say.
 */
export type Answer =
  | { is: 'yes' | 'no'; note?: string | undefined }
  | { is: 'words'; note: string }
  | { is: 'unknown' };

export interface CompareRow {
  label: string;
  /** What the label means, where a reader could take it two ways. */
  about?: string;
  answers: Record<AppId, Answer>;
}

export interface CompareGroup {
  title: string;
  rows: CompareRow[];
}

const play = (id: string) => `https://play.google.com/store/apps/details?id=${id}`;

export const APPS: Record<AppId, ComparedApp> = {
  lelap: { name: 'Lelap', sources: [] },
  smart: {
    name: 'Smart AudioBook Player',
    sources: [{ label: 'Google Play', url: play('ak.alizandro.smartaudiobookplayer') }],
  },
  voice: {
    name: 'Voice',
    sources: [
      { label: 'Google Play', url: play('de.ph1b.audiobook') },
      { label: 'its site', url: 'https://voice.woitaschek.de/' },
      { label: 'its questions and answers', url: 'https://voice.woitaschek.de/faq/' },
      { label: 'GitHub', url: 'https://github.com/PaulWoitaschek/Voice' },
    ],
  },
  listen: {
    name: 'Listen Audiobook Player',
    sources: [
      { label: 'Google Play', url: play('com.acmeandroid.listen') },
      { label: 'its site', url: 'https://com-acmeandroid-listen.web.app/' },
    ],
  },
  audiobookshelf: {
    name: 'Audiobookshelf',
    sources: [
      { label: 'Google Play', url: play('com.audiobookshelf.app') },
      { label: 'the app on GitHub', url: 'https://github.com/advplyr/audiobookshelf-app' },
      { label: 'the server on GitHub', url: 'https://github.com/audiobookshelf/audiobookshelf' },
      { label: 'about the beta', url: 'https://www.audiobookshelf.org/docs/faq/app-beta' },
      {
        label: 'custom metadata providers',
        url: 'https://www.audiobookshelf.org/guides/custom_metadata_providers',
      },
    ],
  },
  bookplayer: {
    name: 'BookPlayer',
    sources: [
      { label: 'its site', url: 'https://bookplayer.app/' },
      { label: 'App Store', url: 'https://apps.apple.com/us/app/bookplayer/id1138219998' },
      { label: 'Google Play', url: play('com.tortugapower.audiobookplayer') },
      { label: 'the iPhone app on GitHub', url: 'https://github.com/TortugaPower/BookPlayer' },
      {
        label: 'the Android app on GitHub',
        url: 'https://github.com/TortugaPower/bookplayer-android',
      },
      { label: 'its privacy policy', url: 'https://bookplayer.app/privacy/' },
    ],
  },
  prologue: {
    name: 'Prologue',
    sources: [
      { label: 'its site', url: 'https://prologue.audio/' },
      { label: 'its releases', url: 'https://prologue.audio/releases/' },
      {
        label: 'App Store',
        url: 'https://apps.apple.com/us/app/prologue-audiobook-player/id1459223267',
      },
      { label: 'Google Play', url: play('audio.prologue.android') },
      { label: 'its privacy policy', url: 'https://prologue.audio/privacy/' },
    ],
  },
};

const yes = (note?: string): Answer => ({ is: 'yes', note });
const no = (note?: string): Answer => ({ is: 'no', note });
const words = (note: string): Answer => ({ is: 'words', note });
const unknown: Answer = { is: 'unknown' };

export const GROUPS: CompareGroup[] = [
  {
    title: 'Where it runs',
    rows: [
      {
        label: 'Android app',
        answers: {
          lelap: yes(),
          smart: yes(),
          voice: yes(),
          listen: yes(),
          audiobookshelf: yes('A beta, its makers say'),
          bookplayer: yes('Since May 2026'),
          prologue: yes('Since October 2026'),
        },
      },
      {
        label: 'iPhone app',
        answers: {
          lelap: no('Use the web app'),
          smart: no(),
          voice: no(),
          listen: no(),
          audiobookshelf: words('A test version, now full'),
          bookplayer: yes(),
          prologue: yes(),
        },
      },
      {
        label: 'Works in a browser',
        answers: {
          lelap: yes(),
          smart: no(),
          voice: no(),
          listen: no(),
          audiobookshelf: yes('From your server'),
          bookplayer: yes(),
          prologue: no(),
        },
      },
      {
        label: 'Android Auto',
        answers: {
          lelap: yes(),
          smart: yes(),
          voice: yes(),
          listen: yes(),
          audiobookshelf: yes(),
          bookplayer: yes(),
          prologue: unknown,
        },
      },
      {
        label: 'CarPlay',
        answers: {
          lelap: no(),
          smart: no(),
          voice: no(),
          listen: no(),
          audiobookshelf: no(),
          bookplayer: yes(),
          prologue: yes(),
        },
      },
      {
        label: 'App on a watch',
        answers: {
          lelap: no(),
          smart: no(),
          voice: no(),
          listen: unknown,
          audiobookshelf: no(),
          bookplayer: yes('Apple Watch and Wear OS'),
          prologue: yes('Apple Watch, paid'),
        },
      },
      {
        label: 'Home screen widget',
        answers: {
          lelap: yes('Android app'),
          smart: yes(),
          voice: yes(),
          listen: yes(),
          audiobookshelf: yes('Android'),
          bookplayer: yes(),
          prologue: yes('iPhone'),
        },
      },
      {
        label: 'Casts to speakers',
        answers: {
          lelap: yes('Google Cast, Sonos, DLNA; AirPlay in Safari'),
          smart: yes('Chromecast'),
          voice: no(),
          listen: no('Uses the phone’s own output menu'),
          audiobookshelf: yes('Chromecast'),
          bookplayer: yes('AirPlay on iPhone'),
          prologue: unknown,
        },
      },
    ],
  },
  {
    title: 'What it plays',
    rows: [
      {
        label: 'Audiobook files on the phone',
        answers: {
          lelap: yes('Folders on Android, imported files in a browser'),
          smart: yes(),
          voice: yes(),
          listen: yes(),
          audiobookshelf: no('Plays from its server'),
          bookplayer: yes(),
          prologue: no('Plays from your server'),
        },
      },
      {
        label: 'Your own server',
        answers: {
          lelap: yes(
            'Audiobookshelf, Plex, Jellyfin, Emby, Navidrome, WebDAV, S3, OPDS; SMB and SFTP on Android',
          ),
          smart: no(),
          voice: yes('Audiobookshelf'),
          listen: yes('Plex and Audiobookshelf, by downloading'),
          audiobookshelf: yes('Audiobookshelf'),
          bookplayer: yes('Jellyfin and Audiobookshelf'),
          prologue: yes('Plex and Audiobookshelf'),
        },
      },
      {
        label: 'Podcasts',
        answers: {
          lelap: yes(),
          smart: no(),
          voice: words('A trial for some new listeners'),
          listen: unknown,
          audiobookshelf: yes('Those on your server'),
          bookplayer: no(),
          prologue: no(),
        },
      },
      {
        label: 'Reads ebooks',
        about: 'EPUB or PDF',
        answers: {
          lelap: no('Audio only'),
          smart: no(),
          voice: no(),
          listen: no(),
          audiobookshelf: yes('Comics and Kindle files too'),
          bookplayer: no(),
          prologue: yes('Highlights the text as the book plays'),
        },
      },
    ],
  },
  {
    title: 'Listening',
    rows: [
      {
        label: 'Sleep timer that fades out',
        answers: {
          lelap: yes('Not on iPhone'),
          smart: yes(),
          voice: yes(),
          listen: yes(),
          audiobookshelf: yes(),
          bookplayer: yes('iPhone app'),
          prologue: yes(),
        },
      },
      {
        label: 'Shake for more time',
        answers: {
          lelap: yes('Android app'),
          smart: yes(),
          voice: yes(),
          listen: yes(),
          audiobookshelf: yes('Android'),
          bookplayer: yes('iPhone app'),
          prologue: unknown,
        },
      },
      {
        label: 'Speed for each book',
        answers: {
          lelap: yes(),
          smart: unknown,
          voice: yes(),
          listen: yes(),
          audiobookshelf: no('One speed for all'),
          bookplayer: yes(),
          prologue: yes(),
        },
      },
      {
        label: 'Skips silence',
        answers: {
          lelap: yes('Most files in a browser'),
          smart: unknown,
          voice: yes(),
          listen: yes(),
          audiobookshelf: no(),
          bookplayer: no(),
          prologue: unknown,
        },
      },
      {
        label: 'Makes quiet voices louder',
        answers: {
          lelap: yes(),
          smart: yes('Full version'),
          voice: yes(),
          listen: yes(),
          audiobookshelf: no(),
          bookplayer: yes(),
          prologue: yes(),
        },
      },
      {
        label: 'Listening statistics',
        answers: {
          lelap: yes(),
          smart: yes(),
          voice: yes(),
          listen: unknown,
          audiobookshelf: yes(),
          bookplayer: yes(),
          prologue: yes(),
        },
      },
    ],
  },
  {
    title: 'Add-ons and other services',
    rows: [
      {
        label: 'Scrobbles what you play',
        about: 'to a reading tracker, by itself',
        answers: {
          lelap: yes('Hardcover, Open Library, gPodder, or an add-on of your own'),
          smart: no(),
          voice: no(),
          listen: no(),
          audiobookshelf: no(),
          bookplayer: yes('Hardcover'),
          prologue: no(),
        },
      },
      {
        label: 'Shows your lists from a reading tracker',
        about: 'such as Want to read',
        answers: {
          lelap: yes('Hardcover and BookWyrm, or any list through an add-on of your own'),
          smart: no(),
          voice: no(),
          listen: no(),
          audiobookshelf: no(),
          bookplayer: no(),
          prologue: no(),
        },
      },
      {
        label: 'Custom add-ons',
        about: 'anyone can build one, and you choose which to add',
        answers: {
          lelap: yes('For lists, book details, audio and scrobbling'),
          smart: no(),
          voice: no(),
          listen: no(),
          audiobookshelf: words('For book details, on your server'),
          bookplayer: no(),
          prologue: no(),
        },
      },
    ],
  },
  {
    title: 'Your place on other devices',
    rows: [
      {
        label: 'Syncs your place',
        answers: {
          lelap: yes('Pair with a code'),
          smart: no(),
          voice: words('Through Audiobookshelf, or a folder you sync'),
          listen: yes('The five latest books'),
          audiobookshelf: yes('Through your server'),
          bookplayer: yes('With Pro'),
          prologue: yes(),
        },
      },
      {
        label: 'Where a synced place is kept',
        answers: {
          lelap: words('On our server, encrypted so we can’t read it, or on yours'),
          smart: words('Nowhere'),
          voice: words('Audiobookshelf, or your own folder'),
          listen: words('Google Firebase'),
          audiobookshelf: words('Your own server'),
          bookplayer: words('BookPlayer’s servers'),
          prologue: words('Your iCloud or Google Drive'),
        },
      },
    ],
  },
  {
    title: 'Price and openness',
    rows: [
      {
        label: 'Price',
        about: 'in the United States',
        answers: {
          lelap: words('Free'),
          smart: words('30 days of everything, then one payment for speed, boost and more'),
          voice: words('Free'),
          listen: words('$1.99 once'),
          audiobookshelf: words('Free. You run the server'),
          bookplayer: words('Free. Pro is $4.99 a month or $49.99 a year'),
          prologue: words('Free. Premium is $9.99 once, Apple Watch $4.99'),
        },
      },
      {
        label: 'Works without an account',
        answers: {
          lelap: yes(),
          smart: yes(),
          voice: yes(),
          listen: yes(),
          audiobookshelf: no('You log in to your server'),
          bookplayer: yes(),
          prologue: no('It needs your Plex or Audiobookshelf login'),
        },
      },
      {
        label: 'Open source',
        answers: {
          lelap: yes('AGPL-3.0'),
          smart: no(),
          voice: yes('GPL-3.0'),
          listen: no(),
          audiobookshelf: yes('GPL-3.0'),
          bookplayer: yes('GPL-3.0'),
          prologue: no(),
        },
      },
    ],
  },
];

/** “Which one fits you?”: what somebody wants, and the app for it. Name another app where it fits better. */
export const FITS: { want: string; app: AppId; why: string }[] = [
  {
    want: 'You read the ebook while you listen',
    app: 'prologue',
    why: 'It opens EPUB and PDF and follows the text as the book plays, with books from Plex or Audiobookshelf.',
  },
  {
    want: 'You have an iPhone or a smartwatch',
    app: 'bookplayer',
    why: 'It has apps for the iPhone, Android, Apple Watch and Wear OS, and it is open source.',
  },
  {
    want: 'You run an Audiobookshelf server and want everything on it',
    app: 'audiobookshelf',
    why: 'Its own app has the books, the podcasts and the ebooks.',
  },
  {
    want: 'You want something simple for the files on your Android phone',
    app: 'voice',
    why: 'It is free, calm and open source.',
  },
  {
    want: 'You keep files in folders and want what most people use',
    app: 'smart',
    why: 'It has more than five million downloads on Google Play.',
  },
  {
    want: 'You like to tune the sound and the buttons',
    app: 'listen',
    why: 'You pay once, and it has an equalizer, volume levelling and noise reduction.',
  },
  {
    want: 'Your books are in several places',
    app: 'lelap',
    why: 'It puts your servers, the files on your phone and your podcasts in one library, free, and syncs your place without being able to read it.',
  },
];
