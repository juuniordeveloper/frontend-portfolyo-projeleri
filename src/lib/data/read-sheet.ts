import { ImportError, type SheetReader } from "./import";
import type { SheetReply } from "./sheet.worker";

const TIMEOUT = 120_000;

/** Runs the spreadsheet reader in its own worker, so a large or malformed file cannot freeze the page. */
export const readSheet: SheetReader = (file) =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./sheet.worker.ts", import.meta.url), { type: "module" });
    const finish = (action: () => void) => {
      clearTimeout(timer);
      worker.terminate();
      action();
    };
    const fail = () => finish(() => reject(new ImportError("badSheet")));
    const timer = setTimeout(fail, TIMEOUT);
    worker.onerror = fail;
    worker.onmessage = (event: MessageEvent<SheetReply>) => {
      const reply = event.data;
      if (reply.ok) finish(() => resolve(reply));
      else fail();
    };
    worker.postMessage(file);
  });
