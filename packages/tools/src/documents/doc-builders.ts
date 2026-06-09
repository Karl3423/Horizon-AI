/**
 * Pure builders for calendar/contact/email document formats backing
 * `document.ical.create`, `document.vcard.create`, and `document.eml.create`.
 * They emit RFC-compliant text (iCalendar RFC 5545, vCard RFC 6350, email
 * RFC 5322) with correct escaping and CRLF line endings. No dependencies.
 */
import { randomUUID } from 'node:crypto';

const CRLF = '\r\n';

/** Escape a TEXT value for iCalendar / vCard (backslash, comma, semicolon, newline). */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Fold a content line to <=75 octets per RFC 5545 (continuation lines start with a space). */
function foldLine(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;
  const out: string[] = [];
  let current = '';
  for (const ch of line) {
    if (Buffer.byteLength(current + ch, 'utf8') > 74) {
      out.push(current);
      current = ` ${ch}`;
    } else {
      current += ch;
    }
  }
  if (current) out.push(current);
  return out.join(CRLF);
}

function toICalDate(value: string, allDay: boolean): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: "${value}"`);
  if (allDay) {
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
  }
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export interface ICalEvent {
  summary: string;
  start: string;
  end?: string;
  allDay?: boolean;
  description?: string;
  location?: string;
  url?: string;
  uid?: string;
  organizer?: string;
  attendees?: string[];
}

export function buildICalendar(events: ICalEvent[], prodId = '-//Horizon AI//EN'): string {
  const dtstamp = toICalDate(new Date().toISOString(), false);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${prodId}`,
    'CALSCALE:GREGORIAN',
  ];
  for (const ev of events) {
    const allDay = ev.allDay ?? false;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.uid ?? randomUUID()}`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(
      allDay
        ? `DTSTART;VALUE=DATE:${toICalDate(ev.start, true)}`
        : `DTSTART:${toICalDate(ev.start, false)}`,
    );
    if (ev.end) {
      lines.push(
        allDay
          ? `DTEND;VALUE=DATE:${toICalDate(ev.end, true)}`
          : `DTEND:${toICalDate(ev.end, false)}`,
      );
    }
    lines.push(`SUMMARY:${escapeText(ev.summary)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${escapeText(ev.location)}`);
    if (ev.url) lines.push(`URL:${ev.url}`);
    if (ev.organizer) lines.push(`ORGANIZER:mailto:${ev.organizer}`);
    for (const a of ev.attendees ?? []) lines.push(`ATTENDEE:mailto:${a}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}

export interface VCardContact {
  fullName: string;
  firstName?: string;
  lastName?: string;
  organization?: string;
  title?: string;
  emails?: Array<{ value: string; type?: string }>;
  phones?: Array<{ value: string; type?: string }>;
  url?: string;
  note?: string;
  birthday?: string;
  address?: {
    street?: string;
    city?: string;
    region?: string;
    postalCode?: string;
    country?: string;
  };
}

export function buildVCard(c: VCardContact): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(`FN:${escapeText(c.fullName)}`);
  const last = c.lastName ?? '';
  const first = c.firstName ?? '';
  if (last || first) lines.push(`N:${escapeText(last)};${escapeText(first)};;;`);
  if (c.organization) lines.push(`ORG:${escapeText(c.organization)}`);
  if (c.title) lines.push(`TITLE:${escapeText(c.title)}`);
  for (const e of c.emails ?? []) lines.push(`EMAIL;TYPE=${e.type ?? 'INTERNET'}:${e.value}`);
  for (const p of c.phones ?? []) lines.push(`TEL;TYPE=${p.type ?? 'voice'}:${p.value}`);
  if (c.url) lines.push(`URL:${c.url}`);
  if (c.birthday) lines.push(`BDAY:${c.birthday}`);
  if (c.address) {
    const a = c.address;
    lines.push(
      `ADR;TYPE=home:;;${escapeText(a.street ?? '')};${escapeText(a.city ?? '')};` +
        `${escapeText(a.region ?? '')};${escapeText(a.postalCode ?? '')};${escapeText(a.country ?? '')}`,
    );
  }
  if (c.note) lines.push(`NOTE:${escapeText(c.note)}`);
  lines.push('END:VCARD');
  return lines.map(foldLine).join(CRLF) + CRLF;
}

export interface EmlMessage {
  from: string;
  to: string[];
  subject: string;
  text?: string;
  html?: string;
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  date?: string;
}

function encodeHeader(value: string): string {
  // RFC 2047 encoded-word for non-ASCII header values.
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

export function buildEml(msg: EmlMessage): string {
  if (!msg.text && !msg.html) throw new Error('Provide `text` and/or `html` for the email body.');
  const date = msg.date ? new Date(msg.date) : new Date();
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: "${msg.date}"`);

  const headers: string[] = [
    `From: ${encodeHeader(msg.from)}`,
    `To: ${msg.to.map(encodeHeader).join(', ')}`,
  ];
  if (msg.cc?.length) headers.push(`Cc: ${msg.cc.map(encodeHeader).join(', ')}`);
  if (msg.bcc?.length) headers.push(`Bcc: ${msg.bcc.map(encodeHeader).join(', ')}`);
  if (msg.replyTo) headers.push(`Reply-To: ${encodeHeader(msg.replyTo)}`);
  headers.push(`Subject: ${encodeHeader(msg.subject)}`);
  headers.push(`Date: ${date.toUTCString()}`);
  headers.push(`Message-ID: <${randomUUID()}@horizon.local>`);
  headers.push('MIME-Version: 1.0');

  let body: string;
  if (msg.text && msg.html) {
    const boundary = `=_horizon_${randomUUID().replace(/-/g, '')}`;
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    body =
      `--${boundary}${CRLF}Content-Type: text/plain; charset=UTF-8${CRLF}${CRLF}${msg.text}${CRLF}` +
      `--${boundary}${CRLF}Content-Type: text/html; charset=UTF-8${CRLF}${CRLF}${msg.html}${CRLF}` +
      `--${boundary}--${CRLF}`;
  } else if (msg.html) {
    headers.push('Content-Type: text/html; charset=UTF-8');
    body = msg.html;
  } else {
    headers.push('Content-Type: text/plain; charset=UTF-8');
    body = msg.text ?? '';
  }

  return headers.join(CRLF) + CRLF + CRLF + body + CRLF;
}
