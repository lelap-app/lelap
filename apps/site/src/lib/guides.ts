// The topic pages, for the links between them. The header and footer (Base.astro) and the home
// page name them through `t()`; test/guides.test.ts checks that each is reached from both.

export type Guide = { href: string; label: string; line: string };

export const guides: readonly Guide[] = [
  {
    href: '/sleep/',
    label: 'Falling asleep to a book',
    line: 'The sleep timer, more time from bed, and finding your place in the morning.',
  },
  {
    href: '/servers/',
    label: 'Your own server',
    line: 'Which servers Lelap plays from, at home and away, and what is Android only.',
  },
  {
    href: '/add-ons/',
    label: 'What add-ons do',
    line: 'What brings the books, what an add-on sees, and how to build your own.',
  },
  {
    href: '/switch/',
    label: 'Switching to Lelap',
    line: 'What comes along from Smart AudioBook Player, AntennaPod, Goodreads and OPML.',
  },
  {
    href: '/car-and-offline/',
    label: 'In the car and offline',
    line: 'Car mode, Android Auto, downloads, and what works without a connection.',
  },
];
