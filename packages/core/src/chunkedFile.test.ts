import { describe, expect, it } from 'vitest';

import { CHUNKS_AT_ONCE, type ChunkStore, ChunkedFile, chunkPrint, MANIFEST } from './chunkedFile';

function memoryStore() {
  const files = new Map<string, Uint8Array>();
  const writes: string[] = [];
  let failAfter = Infinity;
  const store: ChunkStore = {
    read: (name) => Promise.resolve(files.get(name)?.slice() ?? null),
    write: (name, bytes) => {
      if (writes.length >= failAfter) return Promise.reject(new Error('tab closed'));
      writes.push(name);
      files.set(name, bytes.slice());
      return Promise.resolve();
    },
    remove: (name) => {
      files.delete(name);
      return Promise.resolve();
    },
    list: () => Promise.resolve([...files.keys()]),
  };
  return { store, files, writes, failAt: (n: number) => (failAfter = n) };
}

const filled = (length: number, seed: number) =>
  Uint8Array.from({ length }, (_, i) => (i * 31 + seed) % 251);

describe('ChunkedFile', () => {
  it('loads nothing before the first save', async () => {
    const { store } = memoryStore();
    expect(await new ChunkedFile(store, 16).load()).toBeNull();
  });

  it('writes every chunk once, then only the changed ones', async () => {
    const { store, writes } = memoryStore();
    const file = new ChunkedFile(store, 16);
    const bytes = filled(100, 1);
    expect(await file.save(bytes)).toEqual({ chunksWritten: 7, bytesWritten: 100 });
    expect(await file.save(bytes)).toEqual({ chunksWritten: 0, bytesWritten: 0 });

    writes.length = 0;
    bytes[40] = 255 - (bytes[40] ?? 0);
    expect(await file.save(bytes)).toEqual({ chunksWritten: 1, bytesWritten: 16 });
    expect(writes).toEqual(['2.3', MANIFEST]);
  });

  it('reads back what was saved, also after growing and shrinking', async () => {
    const { store } = memoryStore();
    const file = new ChunkedFile(store, 16);
    await file.save(filled(100, 1));
    const grown = filled(150, 1);
    await file.save(grown);
    expect(await new ChunkedFile(store, 16).load()).toEqual(grown);
    const shrunk = grown.slice(0, 33);
    await file.save(shrunk);
    expect(await new ChunkedFile(store, 16).load()).toEqual(shrunk);
  });

  it('only rewrites what changed after a fresh load', async () => {
    const { store } = memoryStore();
    await new ChunkedFile(store, 16).save(filled(64, 1));
    const file = new ChunkedFile(store, 16);
    const bytes = (await file.load()) ?? new Uint8Array();
    bytes[0] = 99;
    expect(await file.save(bytes)).toEqual({ chunksWritten: 1, bytesWritten: 16 });
  });

  it('gives the store bytes of their own, not a view into the whole file', async () => {
    const { store } = memoryStore();
    const lengths: [number, number][] = [];
    const write = store.write;
    store.write = (name, bytes) => {
      if (name !== MANIFEST) lengths.push([bytes.length, bytes.buffer.byteLength]);
      return write(name, bytes);
    };
    await new ChunkedFile(store, 16).save(filled(40, 1));
    expect(lengths).toEqual([
      [16, 16],
      [16, 16],
      [8, 8],
    ]);
  });

  it('reads a library whose parts each hold the whole file, as WebKit saved them', async () => {
    const { store, files } = memoryStore();
    const bytes = filled(100, 1);
    await new ChunkedFile(store, 16).save(bytes);
    // An older save's part: its own piece is right, the rest is from then, and longer.
    const older = filled(120, 7);
    older.set(bytes.subarray(16, 32), 16);
    for (const name of files.keys()) {
      if (name !== MANIFEST) files.set(name, name === '1.1' ? older : bytes.slice());
    }
    const file = new ChunkedFile(store, 16);
    expect(await file.load()).toEqual(bytes);
    expect(await file.save(bytes)).toEqual({ chunksWritten: 0, bytesWritten: 0 });
  });

  it('refuses a part that is too short, or too long to be the whole file', async () => {
    for (const length of [15, 17, 31]) {
      const { store, files } = memoryStore();
      await new ChunkedFile(store, 16).save(filled(100, 1));
      files.set('1.1', filled(length, 1));
      await expect(new ChunkedFile(store, 16).load()).rejects.toThrow('part 1');
    }
  });

  it('gives way between every few chunks, and only there', async () => {
    const { store } = memoryStore();
    let pauses = 0;
    const file = new ChunkedFile(store, 16, () => {
      pauses++;
      return Promise.resolve();
    });
    const bytes = filled(16 * CHUNKS_AT_ONCE * 3, 1);
    await file.save(bytes);
    expect(pauses).toBe(2);
    // Also when nothing changed: the fingerprints are the work, not the writes.
    expect(await file.save(bytes)).toEqual({ chunksWritten: 0, bytesWritten: 0 });
    expect(pauses).toBe(4);
    expect(await new ChunkedFile(store, 16).load()).toEqual(bytes);
  });

  it('keeps the last whole save when one is cut short, and clears its strays later', async () => {
    const { store, files, failAt, writes } = memoryStore();
    const file = new ChunkedFile(store, 16);
    const first = filled(64, 1);
    await file.save(first);
    failAt(writes.length + 2);
    await expect(file.save(filled(64, 2))).rejects.toThrow('tab closed');
    expect(await new ChunkedFile(store, 16).load()).toEqual(first);

    failAt(Infinity);
    const third = filled(64, 3);
    await file.save(third);
    expect(await new ChunkedFile(store, 16).load()).toEqual(third);
    expect([...files.keys()].sort()).toEqual(['0.2', '1.2', '2.2', '3.2', MANIFEST].sort());
  });

  it('rewrites everything when the chunk size changed', async () => {
    const { store } = memoryStore();
    await new ChunkedFile(store, 16).save(filled(64, 1));
    const file = new ChunkedFile(store, 32);
    const bytes = (await file.load()) ?? new Uint8Array();
    expect(await file.save(bytes)).toEqual({ chunksWritten: 2, bytesWritten: 64 });
    expect(await new ChunkedFile(store, 32).load()).toEqual(bytes);
  });

  it('says so when the manifest is broken, rather than starting empty', async () => {
    const { store, files } = memoryStore();
    await new ChunkedFile(store, 16).save(filled(64, 1));
    files.set(MANIFEST, new Uint8Array([123, 34]));
    await expect(new ChunkedFile(store, 16).load()).rejects.toThrow('list of parts');
  });

  it('says so when a chunk is missing', async () => {
    const { store, files } = memoryStore();
    await new ChunkedFile(store, 16).save(filled(64, 1));
    files.delete('1.1');
    await expect(new ChunkedFile(store, 16).load()).rejects.toThrow('lost part 1');
  });
});

describe('chunkPrint', () => {
  const key = (bytes: Uint8Array) => chunkPrint(bytes).join(' ');

  it('changes with every single bit, wherever it is', () => {
    const a = filled(103, 1);
    const seen = new Set([key(a)]);
    for (let at = 0; at < a.length; at++) {
      for (let bit = 0; bit < 8; bit++) {
        const b = a.slice();
        b[at] = (b[at] ?? 0) ^ (1 << bit);
        seen.add(key(b));
      }
    }
    expect(seen.size).toBe(1 + 103 * 8);
  });

  it('notices two changes that cancel out in a plain multiply-and-xor hash', () => {
    const a = new Uint8Array(64);
    const b = a.slice();
    // The top bit of two words: only rotations carry it down to the bits that differ.
    b[3] = 0x80;
    b[7] = 0x80;
    expect(key(b)).not.toBe(key(a));
  });

  it('is the same aligned or not, and counts the length', () => {
    const a = filled(103, 1);
    const shifted = new Uint8Array(104);
    shifted.set(a, 1);
    expect(key(shifted.subarray(1))).toBe(key(a));
    const zeros = new Uint8Array(8);
    expect(key(zeros.subarray(0, 7))).not.toBe(key(zeros));
    expect(key(new Uint8Array(0))).not.toBe(key(new Uint8Array(1)));
  });
});
