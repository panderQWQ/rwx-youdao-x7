// SPDX-License-Identifier: MIT
import type {
  SqliteBindParams,
  SqliteDatabase,
  SqliteOpenOptions,
  SqliteRunResult,
  SqliteStatement,
  VirtualUri,
} from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function wrapStatement(nativeStmt: any): SqliteStatement {
  const bindIfPresent = (params?: SqliteBindParams) => {
    if (params !== undefined) {
      nativeStmt.bind(params);
    }
  };
  const wrapper: SqliteStatement = {
    bind(params?: SqliteBindParams): SqliteStatement {
      bindIfPresent(params);
      return wrapper;
    },
    step(): boolean {
      return Boolean(nativeStmt.step());
    },
    row<T = Record<string, unknown>>(): T | null {
      const r = nativeStmt.row();
      return (r ?? null) as T | null;
    },
    get<T = Record<string, unknown>>(params?: SqliteBindParams): T | null {
      const r = params !== undefined ? nativeStmt.get(params) : nativeStmt.get();
      return (r ?? null) as T | null;
    },
    all<T = Record<string, unknown>>(params?: SqliteBindParams): T[] {
      const rows = params !== undefined ? nativeStmt.all(params) : nativeStmt.all();
      return Array.isArray(rows) ? (rows as T[]) : [];
    },
    run(params?: SqliteBindParams): SqliteRunResult {
      const res = params !== undefined ? nativeStmt.run(params) : nativeStmt.run();
      return {
        changes: Number(res?.changes ?? 0),
        lastInsertRowid: Number(res?.lastInsertRowid ?? 0),
      };
    },
    reset(): SqliteStatement {
      nativeStmt.reset();
      return wrapper;
    },
    clearBindings(): SqliteStatement {
      nativeStmt.clearBindings();
      return wrapper;
    },
    finalize(): void {
      nativeStmt.finalize();
    },
    columnNames(): string[] {
      const cols = nativeStmt.columnNameList?.();
      return Array.isArray(cols) ? cols.map(String) : [];
    },
    parameterNames(): string[] {
      const names = nativeStmt.bindParameterList?.();
      return Array.isArray(names) ? names.map(String) : [];
    },
  };
  return wrapper;
}

/**
 * Opens an SQLite3 database backed by native `sqlite3` module.
 * Supports `:memory:`, `data://...`, `tmp://...`, and read-only `app://...` URIs.
 */
export function openDatabase(
  dbPath: VirtualUri | string = ":memory:",
  options: SqliteOpenOptions = {}
): SqliteDatabase {
  const mod = getNativeModule("sqlite3");
  if (!mod) {
    throw new Error("[OpenFalcon SDK] Native 'sqlite3' module unavailable");
  }
  const flags =
    typeof options.flags === "number"
      ? options.flags
      : options.readonly
      ? 1
      : dbPath.startsWith("app://")
      ? 1
      : 6;

  const nativeDb =
    typeof mod.open === "function"
      ? mod.open(dbPath, flags)
      : typeof mod === "function"
      ? new mod(dbPath, flags)
      : null;
  if (!nativeDb) {
    throw new Error(`[OpenFalcon SDK] Failed to open SQLite database: ${dbPath}`);
  }

  let depth = 0;
  const db: SqliteDatabase = {
    exec(sql: string): void {
      nativeDb.exec(sql);
    },
    prepare(sql: string): SqliteStatement {
      return wrapStatement(nativeDb.prepare(sql));
    },
    run(sql: string, params?: SqliteBindParams): SqliteRunResult {
      const stmt = db.prepare(sql);
      try {
        return stmt.run(params);
      } finally {
        stmt.finalize();
      }
    },
    get<T = Record<string, unknown>>(sql: string, params?: SqliteBindParams): T | null {
      const stmt = db.prepare(sql);
      try {
        return stmt.get<T>(params);
      } finally {
        stmt.finalize();
      }
    },
    all<T = Record<string, unknown>>(sql: string, params?: SqliteBindParams): T[] {
      const stmt = db.prepare(sql);
      try {
        return stmt.all<T>(params);
      } finally {
        stmt.finalize();
      }
    },
    transaction<T>(fn: (d: SqliteDatabase) => T): T {
      const sp = depth > 0 ? `sp_${depth}` : "";
      depth += 1;
      try {
        db.exec(sp ? `SAVEPOINT ${sp}` : "BEGIN IMMEDIATE");
        const result = fn(db);
        db.exec(sp ? `RELEASE SAVEPOINT ${sp}` : "COMMIT");
        return result;
      } catch (err) {
        try {
          db.exec(sp ? `ROLLBACK TO SAVEPOINT ${sp}` : "ROLLBACK");
          if (sp) db.exec(`RELEASE SAVEPOINT ${sp}`);
        } catch {
          // ignore rollback secondary errors
        }
        throw err;
      } finally {
        depth -= 1;
      }
    },
    close(): void {
      nativeDb.close();
    },
  };
  return db;
}
