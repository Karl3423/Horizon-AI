import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import {
  type DateTimeUnit,
  addToDateTime,
  convertDateTime,
  diffDateTimes,
} from './datetime-utils.js';

const FORMAT_HINT =
  'Use a named format ("iso", "rfc2822", "http", "sql", "millis", "seconds") or a luxon token pattern (e.g. "yyyy-MM-dd HH:mm").';

const ConvertInput = z
  .object({
    input: z.string().min(1).max(200),
    inputZone: z.string().min(1).max(80).optional(),
    inputFormat: z.string().min(1).max(120).optional(),
    outputZone: z.string().min(1).max(80).optional(),
    outputFormat: z.string().min(1).max(120).optional(),
    locale: z.string().min(2).max(35).optional(),
  })
  .strict();

const ConvertOutput = z
  .object({
    formatted: z.string(),
    iso: z.string(),
    zone: z.string(),
    offsetMinutes: z.number().int(),
    unixSeconds: z.number().int(),
  })
  .strict();

export const DateTimeConvertTool = defineTool({
  id: 'datetime.convert',
  name: 'Convert / Format Date-Time',
  description: `Parses a date-time and converts it between IANA time zones and formats. Provide \`input\` plus optional \`inputZone\`/\`inputFormat\` and \`outputZone\`/\`outputFormat\`. ${FORMAT_HINT} Returns the formatted string, canonical ISO value, resolved zone, UTC offset, and Unix seconds.`,
  category: 'data',
  inputSchema: ConvertInput,
  outputSchema: ConvertOutput,
  permissions: [],
  async execute(_ctx, input) {
    return convertDateTime(input);
  },
});

const UNITS = [
  'years',
  'months',
  'weeks',
  'days',
  'hours',
  'minutes',
  'seconds',
  'milliseconds',
] as const;

const DiffInput = z
  .object({
    start: z.string().min(1).max(200),
    end: z.string().min(1).max(200),
    units: z.array(z.enum(UNITS)).max(8).default(['days', 'hours', 'minutes', 'seconds']),
    zone: z.string().min(1).max(80).optional(),
  })
  .strict();

const DiffOutput = z
  .object({
    diff: z.record(z.string(), z.number()),
    milliseconds: z.number(),
    humanized: z.string(),
  })
  .strict();

export const DateTimeDiffTool = defineTool({
  id: 'datetime.diff',
  name: 'Date-Time Difference',
  description:
    'Computes the difference between two date-times (`start` and `end`, ISO) broken down into the requested `units` (e.g. days+hours+minutes). Returns the per-unit breakdown, total milliseconds, and a human-readable string. Negative values mean `end` is before `start`.',
  category: 'data',
  inputSchema: DiffInput,
  outputSchema: DiffOutput,
  permissions: [],
  async execute(_ctx, input) {
    return diffDateTimes(input.start, input.end, input.units as DateTimeUnit[], input.zone);
  },
});

const AddInput = z
  .object({
    input: z.string().min(1).max(200),
    operation: z.enum(['add', 'subtract']).default('add'),
    duration: z
      .object({
        years: z.number().optional(),
        months: z.number().optional(),
        weeks: z.number().optional(),
        days: z.number().optional(),
        hours: z.number().optional(),
        minutes: z.number().optional(),
        seconds: z.number().optional(),
        milliseconds: z.number().optional(),
      })
      .strict(),
    zone: z.string().min(1).max(80).optional(),
    outputFormat: z.string().min(1).max(120).optional(),
  })
  .strict();

const AddOutput = z
  .object({
    result: z.string(),
    iso: z.string(),
  })
  .strict();

export const DateTimeAddTool = defineTool({
  id: 'datetime.add',
  name: 'Add / Subtract Duration',
  description: `Adds or subtracts a calendar-aware duration (any mix of years/months/weeks/days/hours/minutes/seconds/milliseconds) to a date-time. Set \`operation\` to "add" or "subtract". ${FORMAT_HINT} Returns the resulting formatted string and ISO value.`,
  category: 'data',
  inputSchema: AddInput,
  outputSchema: AddOutput,
  permissions: [],
  async execute(_ctx, input) {
    return addToDateTime({
      input: input.input,
      duration: input.duration,
      operation: input.operation,
      ...(input.zone && { zone: input.zone }),
      ...(input.outputFormat && { outputFormat: input.outputFormat }),
    });
  },
});
