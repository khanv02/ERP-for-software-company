import { getRequestContext } from './request-context.js';

export type LogLevel = 'info' | 'warn' | 'error';

export type LogMeta = Record<string, unknown>;

function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    const code = (err as { code?: unknown }).code;
    return {
      name: err.name,
      message: err.message,
      ...(typeof code === 'string' || typeof code === 'number' ? { code } : {}),
      ...(process.env.NODE_ENV !== 'production' && err.stack ? { stack: err.stack } : {}),
    };
  }
  return { message: String(err) };
}

function writeLog(level: LogLevel, msg: string, meta?: LogMeta): void {
  const ctx = getRequestContext();
  const payload: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    msg,
    ...(ctx?.requestId ? { requestId: ctx.requestId } : {}),
    ...(ctx?.userId ? { userId: ctx.userId } : {}),
    ...(ctx?.role ? { role: ctx.role } : {}),
  };

  if (meta) {
    for (const [key, value] of Object.entries(meta)) {
      if (value === undefined) continue;
      payload[key] = key === 'err' || key === 'error' ? serializeError(value) : value;
    }
  }

  let line: string;
  try {
    line = `${JSON.stringify(payload)}\n`;
  } catch {
    line = `${JSON.stringify({
      timestamp: payload.timestamp,
      level,
      msg,
      requestId: payload.requestId,
      serializationError: true,
    })}\n`;
  }

  if (level === 'error') {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}

export function logInfo(msg: string, meta?: LogMeta): void {
  writeLog('info', msg, meta);
}

export function logWarn(msg: string, meta?: LogMeta): void {
  writeLog('warn', msg, meta);
}

export function logError(msg: string, meta?: LogMeta): void {
  writeLog('error', msg, meta);
}
