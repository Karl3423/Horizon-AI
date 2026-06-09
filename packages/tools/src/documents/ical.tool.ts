import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { type ICalEvent, buildICalendar } from './doc-builders.js';

const EventSchema = z
  .object({
    summary: z.string().min(1).max(1000),
    start: z.string().min(4).max(64),
    end: z.string().min(4).max(64).optional(),
    allDay: z.boolean().default(false),
    description: z.string().max(20_000).optional(),
    location: z.string().max(1000).optional(),
    url: z.string().url().max(2000).optional(),
    uid: z.string().max(255).optional(),
    organizer: z.string().email().optional(),
    attendees: z.array(z.string().email()).max(200).optional(),
  })
  .strict();

const Input = z
  .object({
    events: z.array(EventSchema).min(1).max(500),
    outputPath: z.string().min(1).max(512).default('calendar.ics'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    eventCount: z.number().int().positive(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const DocumentICalCreateTool = defineTool({
  id: 'document.ical.create',
  name: 'Create iCalendar (.ics)',
  description:
    'Creates an RFC 5545 iCalendar (.ics) file with one or more events and saves it to the workspace. Each event needs a `summary` and ISO `start` (plus optional `end`, `allDay`, `location`, `description`, `url`, `organizer`, `attendees`). Importable into Google Calendar, Outlook, and Apple Calendar.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const ics = buildICalendar(input.events as ICalEvent[]);
    const buf = Buffer.from(ics, 'utf8');
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return {
      outputPath: input.outputPath,
      eventCount: input.events.length,
      sizeBytes: buf.byteLength,
    };
  },
});
