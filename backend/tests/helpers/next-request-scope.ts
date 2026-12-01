// Runs a route handler inside the part of Next's request scope that `after()` from next/server
// needs, so a test can call a handler that schedules background work. The scheduled task is dropped.
// Next keeps that scope in two AsyncLocalStorage instances it creates on first load from a global
// its server normally provides; set the global before anything from "next" is imported.
import { AsyncLocalStorage } from "node:async_hooks";

type Scope = { run<T>(store: unknown, callback: () => T): T };

export async function nextRequestScope() {
  const globals = globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage };
  globals.AsyncLocalStorage ??= AsyncLocalStorage;
  const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external");
  const { workUnitAsyncStorage } = await import("next/dist/server/app-render/work-unit-async-storage.external");
  const work: Scope = workAsyncStorage;
  const unit: Scope = workUnitAsyncStorage;
  return <T>(handler: () => Promise<T>) =>
    work.run({ afterContext: { after: () => undefined } }, () => unit.run({ type: "request" }, handler));
}
