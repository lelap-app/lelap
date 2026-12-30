// What /compare/ says about each player. Every answer is read in the app's own documentation, store
// page or source code (listed in APPS) between the two dates in CHECKED, never from memory.

/** The first and the last day the answers were read. Move both when all of them are read again. */
export const CHECKED = { from: '2026-12-30', to: '2026-12-30' };

/** The apps, in the table's order. TypeScript then asks for a new app's answer in every row. */
export const APP_IDS = ['lelap'] as const;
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

export const APPS: Record<AppId, ComparedApp> = {
  lelap: { name: 'Lelap', sources: [] },
};

const yes = (note?: string): Answer => ({ is: 'yes', note });
const no = (note?: string): Answer => ({ is: 'no', note });
const words = (note: string): Answer => ({ is: 'words', note });

export const GROUPS: CompareGroup[] = [
  {
    title: 'Where it runs',
    rows: [
      { label: 'Android app', answers: { lelap: yes() } },
      { label: 'iPhone app', answers: { lelap: no('Use the web app') } },
      { label: 'Works in a browser', answers: { lelap: yes() } },
      { label: 'Android Auto', answers: { lelap: yes() } },
      {
        label: 'Casts to speakers',
        answers: { lelap: yes('Google Cast, Sonos, DLNA, FCast; AirPlay in Safari') },
      },
      { label: 'Syncs between devices', answers: { lelap: yes('Pair with a code') } },
    ],
  },
  {
    title: 'What it plays',
    rows: [
      {
        label: 'Audiobook files on the phone',
        answers: { lelap: yes('Android app') },
      },
      { label: 'Podcasts', answers: { lelap: yes() } },
      { label: 'Free public-domain audiobooks', answers: { lelap: yes('LibriVox') } },
      { label: 'Reads ebooks', about: 'EPUB or PDF', answers: { lelap: no('Audio only') } },
    ],
  },
  {
    title: 'Your own server',
    rows: [
      { label: 'Audiobookshelf', answers: { lelap: yes() } },
      { label: 'Jellyfin', answers: { lelap: yes() } },
      { label: 'Emby', answers: { lelap: yes() } },
      { label: 'Plex', answers: { lelap: yes() } },
      { label: 'Navidrome', about: 'and other Subsonic servers', answers: { lelap: yes() } },
      { label: 'WebDAV', answers: { lelap: yes('Android app') } },
      { label: 'SMB or SFTP', answers: { lelap: yes('Android app') } },
      { label: 'S3-compatible storage', answers: { lelap: yes() } },
      { label: 'OPDS catalogs', answers: { lelap: yes() } },
    ],
  },
  {
    title: 'Listening',
    rows: [
      { label: 'Sleep timer that fades out', answers: { lelap: yes('Not on iPhone') } },
      { label: 'Stops at the end of a chapter', answers: { lelap: yes() } },
      { label: 'Shake for more time', answers: { lelap: yes('Android app') } },
      { label: 'Speed for each book', answers: { lelap: yes() } },
      { label: 'Skips silence', answers: { lelap: yes('Most files in a browser') } },
      { label: 'Makes voices clearer', answers: { lelap: yes() } },
      { label: 'Bookmarks with notes', answers: { lelap: yes() } },
      {
        label: 'Finds chapters in a file without any',
        answers: { lelap: yes('Android app') },
      },
      { label: 'Works offline', answers: { lelap: yes() } },
    ],
  },
  {
    title: 'Price and openness',
    rows: [
      { label: 'Price', answers: { lelap: words('Free') } },
      { label: 'Without ads', answers: { lelap: yes() } },
      { label: 'Works without an account', answers: { lelap: yes() } },
      { label: 'Open source', answers: { lelap: yes('AGPL-3.0') } },
    ],
  },
];

/** “Which one fits you?”: what somebody wants, and the app for it. Name another app where it fits better. */
export const FITS: { want: string; app: AppId; why: string }[] = [
  {
    want: 'You have books on more than one kind of server',
    app: 'lelap',
    why: 'It puts them in one library, beside your podcasts and the files on your phone.',
  },
  {
    want: 'You fall asleep to a book',
    app: 'lelap',
    why: 'The timer fades out, and in the morning it offers the place where you last used the player.',
  },
  {
    want: 'You listen on an Android phone and a computer',
    app: 'lelap',
    why: 'The web app keeps the same place, with no account.',
  },
];
