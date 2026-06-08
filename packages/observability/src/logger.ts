import pino from 'pino';
import type { LoggerPort, LogLevel } from '@horizon/application';

export interface LoggerOptions {
  readonly level: LogLevel;
  readonly service: string;
  readonly pretty?: boolean;
  readonly redactKeys?: readonly string[];
}

export function createLogger(opts: LoggerOptions): LoggerPort {
  const root = pino({
    level: opts.level,
    base: { service: opts.service },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: [...(opts.redactKeys ?? defaultRedactKeys)], censor: '[redacted]' },
    ...(opts.pretty && {
      transport: { target: 'pino-pretty', options: { colorize: true } },
    }),
  });
  return wrap(root);
}

const defaultRedactKeys = [
  'password',
  'passwordHash',
  'hashedPassword',
  'authorization',
  'cookie',
  'refreshToken',
  '*.password',
  '*.refreshToken',
  '*.token',
  '*.accessToken',
];

function wrap(logger: pino.Logger): LoggerPort {
  return {
    fatal: (m, msg) => emit(logger, 'fatal', m, msg),
    error: (m, msg) => emit(logger, 'error', m, msg),
    warn: (m, msg) => emit(logger, 'warn', m, msg),
    info: (m, msg) => emit(logger, 'info', m, msg),
    debug: (m, msg) => emit(logger, 'debug', m, msg),
    trace: (m, msg) => emit(logger, 'trace', m, msg),
    child: (bindings) => wrap(logger.child(bindings)),
  };
}

function emit(
  logger: pino.Logger,
  lvl: pino.Level,
  m: Record<string, unknown> | string,
  msg?: string,
): void {
  if (typeof m === 'string') logger[lvl](m);
  else logger[lvl](m, msg ?? '');
}
