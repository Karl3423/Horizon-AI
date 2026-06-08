import pino from 'pino';
import type { LoggerPort, LogLevel } from '@horizon/application';

export interface PinoLoggerOptions {
  readonly level: LogLevel;
  readonly service: string;
  readonly pretty?: boolean;
}

function hasPinoPretty(): boolean {
  try {
    require.resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

export function createPinoLogger(opts: PinoLoggerOptions): LoggerPort {
  const enablePretty = Boolean(opts.pretty) && hasPinoPretty();
  const root = pino({
    level: opts.level,
    base: { service: opts.service },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(enablePretty && {
      transport: { target: 'pino-pretty', options: { colorize: true } },
    }),
  });
  return wrap(root);
}

function wrap(logger: pino.Logger): LoggerPort {
  return {
    fatal: (meta, msg) => emit(logger, 'fatal', meta, msg),
    error: (meta, msg) => emit(logger, 'error', meta, msg),
    warn: (meta, msg) => emit(logger, 'warn', meta, msg),
    info: (meta, msg) => emit(logger, 'info', meta, msg),
    debug: (meta, msg) => emit(logger, 'debug', meta, msg),
    trace: (meta, msg) => emit(logger, 'trace', meta, msg),
    child: (bindings) => wrap(logger.child(bindings)),
  };
}

function emit(
  logger: pino.Logger,
  lvl: pino.Level,
  meta: Record<string, unknown> | string,
  msg?: string,
): void {
  if (typeof meta === 'string') logger[lvl](meta);
  else logger[lvl](meta, msg ?? '');
}
