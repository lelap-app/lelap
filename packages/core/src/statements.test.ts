// Every query frees its statement, also one that fails.
import initSqlJs from 'sql.js';
import { beforeEach, describe, expect, it } from 'vitest';

import { freeingStatements, type StatementClient } from './statements';

/** expo-sqlite's statements over sql.js, counting the ones not freed. */
async function standIn() {
  const SQL = await initSqlJs();
  const sqlite = new SQL.Database();
  const counts = { open: 0, prepared: 0 };
  const client: StatementClient = {
    prepareSync(sql) {
      const statement = sqlite.prepare(sql);
      counts.open++;
      counts.prepared++;
      const run = <Row>(params: unknown[], read: () => Row) => {
        statement.bind(params as never);
        const rows: Row[] = [];
        while (statement.step()) rows.push(read());
        return {
          changes: sqlite.getRowsModified(),
          lastInsertRowId: 0,
          getAllSync: () => rows,
          getFirstSync: () => rows[0] ?? null,
        };
      };
      return {
        executeSync: (params) => run(params, () => statement.getAsObject()),
        executeForRawResultSync: (params) => run(params, () => statement.get() as unknown[]),
        finalizeSync: () => {
          counts.open--;
          statement.free();
        },
      };
    },
  };
  sqlite.exec('CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER)');
  return { client, counts };
}

describe('freeingStatements', () => {
  let made: Awaited<ReturnType<typeof standIn>>;
  beforeEach(async () => {
    made = await standIn();
  });

  it('frees each statement and keeps its answer', () => {
    const client = freeingStatements(made.client);
    expect(client.prepareSync('INSERT INTO t VALUES (?, ?)').executeSync(['a', 1]).changes).toBe(1);
    client.prepareSync('INSERT INTO t VALUES (?, ?)').executeSync(['b', 2]);
    const all = client.prepareSync('SELECT id, n FROM t ORDER BY n').executeForRawResultSync([]);
    expect(all.getAllSync()).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
    expect(
      client.prepareSync('SELECT n FROM t WHERE id = ?').executeSync(['c']).getFirstSync(),
    ).toBe(null);
    expect(made.counts).toEqual({ open: 0, prepared: 4 });
  });

  it('frees a statement that fails, and gives its error', () => {
    const client = freeingStatements(made.client);
    const insert = client.prepareSync('INSERT INTO t VALUES (?, ?)');
    insert.executeSync(['a', 1]);
    expect(() => insert.executeSync(['a', 1])).toThrow(/UNIQUE/);
    expect(made.counts.open).toBe(0);
  });
});
