/**
 * Pure date/time helpers backing the `datetime.*` tools. Built on luxon for
 * robust IANA time-zone handling and parsing. All functions are deterministic
 * given explicit zones/inputs and throw a readable error on invalid input.
 */
import { DateTime, Duration, type DurationLikeObject } from 'luxon';

export type NamedFormat = 'iso' | 'rfc2822' | 'http' | 'sql' | 'millis' | 'seconds';

export type DateTimeUnit =
  | 'years'
  | 'months'
  | 'weeks'
  | 'days'
  | 'hours'
  | 'minutes'
  | 'seconds'
  | 'milliseconds';

function parseDateTime(input: string, zone?: string, format?: string): DateTime {
  const opts = zone ? { zone, setZone: false } : {};
  let dt: DateTime;
  switch (format) {
    case undefined:
    case '':
    case 'iso':
      dt = DateTime.fromISO(input, opts);
      break;
    case 'rfc2822':
      dt = DateTime.fromRFC2822(input, opts);
      break;
    case 'http':
      dt = DateTime.fromHTTP(input, opts);
      break;
    case 'sql':
      dt = DateTime.fromSQL(input, opts);
      break;
    case 'millis':
      dt = DateTime.fromMillis(Number(input), zone ? { zone } : {});
      break;
    case 'seconds':
      dt = DateTime.fromSeconds(Number(input), zone ? { zone } : {});
      break;
    default:
      dt = DateTime.fromFormat(input, format, opts);
  }
  if (!dt.isValid) {
    throw new Error(`Invalid datetime "${input}": ${dt.invalidReason ?? 'unparseable'}`);
  }
  return dt;
}

function formatDateTime(dt: DateTime, format?: string, locale?: string): string {
  const d = locale ? dt.setLocale(locale) : dt;
  switch (format) {
    case undefined:
    case '':
    case 'iso':
      return d.toISO() ?? '';
    case 'rfc2822':
      return d.toRFC2822() ?? '';
    case 'http':
      return d.toHTTP() ?? '';
    case 'sql':
      return d.toSQL() ?? '';
    case 'millis':
      return String(d.toMillis());
    case 'seconds':
      return String(Math.floor(d.toSeconds()));
    default:
      return d.toFormat(format);
  }
}

export interface ConvertResult {
  readonly formatted: string;
  readonly iso: string;
  readonly zone: string;
  readonly offsetMinutes: number;
  readonly unixSeconds: number;
}

export function convertDateTime(opts: {
  input: string;
  inputZone?: string;
  inputFormat?: string;
  outputZone?: string;
  outputFormat?: string;
  locale?: string;
}): ConvertResult {
  let dt = parseDateTime(opts.input, opts.inputZone, opts.inputFormat);
  if (opts.outputZone) dt = dt.setZone(opts.outputZone);
  if (!dt.isValid) throw new Error(`Invalid output zone "${opts.outputZone}".`);
  return {
    formatted: formatDateTime(dt, opts.outputFormat, opts.locale),
    iso: dt.toISO() ?? '',
    zone: dt.zoneName ?? 'local',
    offsetMinutes: dt.offset,
    unixSeconds: Math.floor(dt.toSeconds()),
  };
}

export function diffDateTimes(
  start: string,
  end: string,
  units: DateTimeUnit[],
  zone?: string,
): { diff: Record<string, number>; milliseconds: number; humanized: string } {
  const a = parseDateTime(start, zone);
  const b = parseDateTime(end, zone);
  const useUnits =
    units.length > 0 ? units : (['days', 'hours', 'minutes', 'seconds'] as DateTimeUnit[]);
  const dur = b.diff(a, useUnits);
  const obj = dur.toObject();
  const diff: Record<string, number> = {};
  for (const u of useUnits) diff[u] = Number((obj[u] ?? 0).toFixed(6));
  return {
    diff,
    milliseconds: b.toMillis() - a.toMillis(),
    humanized: dur.toHuman(),
  };
}

export function addToDateTime(opts: {
  input: string;
  duration: DurationLikeObject;
  operation: 'add' | 'subtract';
  zone?: string;
  outputFormat?: string;
}): { result: string; iso: string } {
  const dt = parseDateTime(opts.input, opts.zone);
  const dur = Duration.fromObject(opts.duration);
  const next = opts.operation === 'subtract' ? dt.minus(dur) : dt.plus(dur);
  return { result: formatDateTime(next, opts.outputFormat), iso: next.toISO() ?? '' };
}
