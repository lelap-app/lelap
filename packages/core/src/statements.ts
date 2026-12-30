// Frees each database statement as soon as its answer is read.

type Params = unknown[];
type Result<Row> = {
  changes: number;
  lastInsertRowId: number;
  getAllSync(): Row[];
  getFirstSync(): Row | null;
};
type Statement = {
  executeSync(params: Params): Result<Record<string, unknown>>;
  executeForRawResultSync(params: Params): Result<unknown[]>;
  finalizeSync(): void;
};
/** The part of expo-sqlite's database that Drizzle uses. */
export type StatementClient = { prepareSync(sql: string): Statement };

/**
 * An expo-sqlite database for Drizzle that frees every statement. Drizzle prepares one for each
 * query and only drops it, and expo-sqlite keeps a dropped statement until the database closes:
 * several kilobytes a query, for as long as the app runs. Here the answer is read whole, then the
 * statement is freed. A query run again is prepared again.
 */
export function freeingStatements(client: StatementClient): StatementClient {
  const once = <Row>(sql: string, execute: (statement: Statement) => Result<Row>): Result<Row> => {
    const statement = client.prepareSync(sql);
    let answer: Result<Row>;
    try {
      const result = execute(statement);
      const { changes, lastInsertRowId } = result;
      const rows = result.getAllSync();
      answer = {
        changes,
        lastInsertRowId,
        getAllSync: () => rows,
        getFirstSync: () => rows[0] ?? null,
      };
    } catch (error) {
      try {
        statement.finalizeSync();
      } catch {
        // SQLite repeats the statement's own error here; the first one says what went wrong.
      }
      throw error;
    }
    statement.finalizeSync();
    return answer;
  };
  return {
    prepareSync: (sql) => ({
      executeSync: (params) => once(sql, (s) => s.executeSync(params)),
      executeForRawResultSync: (params) => once(sql, (s) => s.executeForRawResultSync(params)),
      finalizeSync: () => {},
    }),
  };
}
