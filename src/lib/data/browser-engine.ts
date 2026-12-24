import type { AsyncDuckDBConnection } from "@duckdb/duckdb-wasm";
import { plainValue, type Engine, type Row } from "./engine";

const BASE = `/duckdb/${process.env.NEXT_PUBLIC_ENGINE_VERSION}`;
/** Size of the unpacked engine, for the progress bar: the compressed length is not what gets counted. */
const ENGINE_BYTES = 36_000_000;

let engine: Promise<Engine> | null = null;
const listeners = new Set<(share: number) => void>();
let progress = 0;

/** Reports how much of the engine has arrived, from 0 to 1. */
export function onEngineProgress(listener: (share: number) => void): () => void {
  listeners.add(listener);
  listener(progress);
  return () => listeners.delete(listener);
}

/** Starts the database once per page. A failed start can be tried again. */
export function openEngine(): Promise<Engine> {
  engine ??= start().catch((error: unknown) => {
    engine = null;
    throw error;
  });
  return engine;
}

async function start(): Promise<Engine> {
  const duckdb = await import("@duckdb/duckdb-wasm");
  const worker = new Worker(`${BASE}/duckdb-browser-eh.worker.js`);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  try {
    await db.instantiate(`${BASE}/duckdb-eh.wasm`, null, (loaded) => {
      progress = Math.min(1, loaded.bytesLoaded / ENGINE_BYTES);
      for (const listener of listeners) listener(progress);
    });
    await db.open({ query: { castBigIntToDouble: true } });
  } catch (error) {
    worker.terminate();
    throw error;
  }
  const connection: AsyncDuckDBConnection = await db.connect();
  // The engine would otherwise try to fetch extensions from the network.
  await connection.query("SET autoinstall_known_extensions = false; SET autoload_known_extensions = false");

  return {
    async query(sql) {
      const table = await connection.query(sql);
      const names = table.schema.fields.map((field) => field.name);
      const rows: Row[] = [];
      for (const row of table) {
        const plain: Row = {};
        for (const name of names) plain[name] = plainValue((row as Record<string, unknown>)[name]);
        rows.push(plain);
      }
      return rows;
    },
    async registerText(name, text) {
      await db.registerFileText(name, text);
    },
    async registerFile(name, file) {
      // Read in pieces by the worker, so a large file is never held in memory as a whole.
      await db.registerFileHandle(name, file, duckdb.DuckDBDataProtocol.BROWSER_FILEREADER, true);
    },
    async drop(name) {
      await db.dropFile(name);
    },
  };
}
