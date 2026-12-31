import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextState {
  requestId: string;
  userId?: string;
  role?: string;
  startNs: bigint;
  dbQueryCount: number;
  dbDurationMs: number;
}

const requestContextStorage = new AsyncLocalStorage<RequestContextState>();

export function runWithRequestContext<T>(
  state: RequestContextState,
  fn: () => T,
): T {
  return requestContextStorage.run(state, fn);
}

export function getRequestContext(): RequestContextState | undefined {
  return requestContextStorage.getStore();
}

export function getRequestId(): string | undefined {
  return requestContextStorage.getStore()?.requestId;
}

export function setRequestActor(userId: string, role: string): void {
  const ctx = requestContextStorage.getStore();
  if (!ctx) return;
  ctx.userId = userId;
  ctx.role = role;
}

export function recordDbQueryTiming(durationMs: number): void {
  const ctx = requestContextStorage.getStore();
  if (!ctx) return;
  ctx.dbQueryCount += 1;
  ctx.dbDurationMs += durationMs;
}
