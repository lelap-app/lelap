/* global addon, lelap */
// A Lelap add-on that runs inside the app (protocol revision 9). It reads a `books.json` from a
// server on your own network and offers those books with their files. Install it in Lelap under
// Settings → Library and sources → Add-ons by pasting the address of this file, then type your
// server's address in the form. The app lets it reach only that address: on Android a home
// address must be one the listener typed, so `sandbox.hosts` can't name it.
//
// books.json: [{ "id": "secret-garden", "title": "…", "author": "…", "cover": "http://…/cover.jpg",
//   "parts": [{ "url": "http://…/01.mp3", "title": "Chapter 1", "durationMs": 1234000 }] }]

function load(settings) {
  var base = settings.address.replace(/\/+$/, '');
  return lelap.fetch(base + '/books.json').then(function (response) {
    if (!response.ok) throw new Error('books.json answered ' + response.status);
    return response.json();
  });
}

function find(id, settings) {
  return load(settings).then(function (books) {
    return (
      books.filter(function (b) {
        return 'shelf:' + b.id === id;
      })[0] || null
    );
  });
}

addon({
  manifest: {
    id: 'org.example.homeshelf',
    version: '2.0.0',
    protocol: 1,
    protocolVersion: 9,
    name: 'Home shelf',
    description: 'Audiobooks listed in books.json on a server at home.',
    types: ['audiobook'],
    resources: ['catalog', 'meta', 'stream'],
    idPrefixes: ['shelf:'],
    catalogs: [{ type: 'audiobook', id: 'all', name: 'Home shelf' }],
    sandbox: { hosts: [] },
    settings: [
      {
        key: 'address',
        label: 'Address',
        type: 'url',
        required: true,
        host: true,
        placeholder: 'http://192.168.1.20:8080',
        help: 'The folder on your server that holds books.json.',
      },
    ],
  },
  catalog: function (args) {
    return load(args.settings).then(function (books) {
      return {
        metas: books.map(function (b) {
          return {
            id: 'shelf:' + b.id,
            type: 'audiobook',
            name: b.title,
            author: b.author,
            cover: b.cover,
          };
        }),
      };
    });
  },
  meta: function (args) {
    return find(args.id, args.settings).then(function (b) {
      return (
        b && {
          meta: { id: args.id, type: 'audiobook', name: b.title, author: b.author, cover: b.cover },
        }
      );
    });
  },
  stream: function (args) {
    return find(args.id, args.settings).then(function (b) {
      return {
        streams: b ? [{ sourceKey: 'home-shelf:' + b.id, name: 'Home shelf', parts: b.parts }] : [],
      };
    });
  },
});
