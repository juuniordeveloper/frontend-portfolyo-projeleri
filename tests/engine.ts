import { createRequire } from "node:module";
import path from "node:path";
import { plainValue, type Engine, type Row } from "@/lib/data/engine";

const require = createRequire(import.meta.url);

/** The same DuckDB build the browser runs, driven from Node so SQL is tested for real. */
export async function createTestEngine(): Promise<Engine> {
  const dist = path.dirname(require.resolve("@duckdb/duckdb-wasm"));
  const duckdb = require(path.join(dist, "duckdb-node-blocking.cjs"));
  const bundle = { mainModule: path.join(dist, "duckdb-eh.wasm"), mainWorker: "" };
  const db = await duckdb.createDuckDB({ mvp: bundle, eh: bundle }, new duckdb.VoidLogger(), duckdb.NODE_RUNTIME);
  await db.instantiate();
  db.open({});
  const connection = db.connect();
  connection.query("SET autoinstall_known_extensions = false; SET autoload_known_extensions = false");
  return {
    async query(sql) {
      const table = connection.query(sql);
      const names: string[] = table.schema.fields.map((field: { name: string }) => field.name);
      return table.toArray().map((row: Record<string, unknown>) => {
        const plain: Row = {};
        for (const name of names) plain[name] = plainValue(row[name]);
        return plain;
      });
    },
    async registerText(name, text) {
      db.registerFileText(name, text);
    },
    async registerFile(name, file) {
      db.registerFileBuffer(name, new Uint8Array(await file.arrayBuffer()));
    },
    async drop(name) {
      db.dropFile(name);
    },
  };
}
