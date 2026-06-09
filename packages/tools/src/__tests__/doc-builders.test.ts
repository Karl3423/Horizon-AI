import { describe, expect, it } from 'vitest';
import { buildEml, buildICalendar, buildVCard } from '../documents/doc-builders.js';

describe('buildICalendar', () => {
  it('emits a valid VEVENT with escaped text and UTC times', () => {
    const ics = buildICalendar([
      {
        summary: 'Team; Sync, Q1',
        start: '2024-06-01T09:00:00Z',
        end: '2024-06-01T10:00:00Z',
        location: 'Room 1',
        uid: 'fixed-uid',
      },
    ]);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('UID:fixed-uid');
    expect(ics).toContain('DTSTART:20240601T090000Z');
    expect(ics).toContain('DTEND:20240601T100000Z');
    expect(ics).toContain('SUMMARY:Team\\; Sync\\, Q1');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics.endsWith('\r\n')).toBe(true);
  });

  it('uses DATE value for all-day events', () => {
    const ics = buildICalendar([
      { summary: 'Holiday', start: '2024-12-25T00:00:00Z', allDay: true },
    ]);
    expect(ics).toContain('DTSTART;VALUE=DATE:20241225');
  });
});

describe('buildVCard', () => {
  it('emits FN, N, and typed contact fields', () => {
    const vcf = buildVCard({
      fullName: 'Ada Lovelace',
      firstName: 'Ada',
      lastName: 'Lovelace',
      organization: 'Analytical Engines',
      emails: [{ value: 'ada@example.com', type: 'work' }],
      phones: [{ value: '+1-555-0100' }],
    });
    expect(vcf).toContain('BEGIN:VCARD');
    expect(vcf).toContain('FN:Ada Lovelace');
    expect(vcf).toContain('N:Lovelace;Ada;;;');
    expect(vcf).toContain('EMAIL;TYPE=work:ada@example.com');
    expect(vcf).toContain('TEL;TYPE=voice:+1-555-0100');
    expect(vcf).toContain('END:VCARD');
  });
});

describe('buildEml', () => {
  it('builds multipart/alternative when text and html are given', () => {
    const eml = buildEml({
      from: 'a@example.com',
      to: ['b@example.com', 'c@example.com'],
      subject: 'Hi',
      text: 'plain body',
      html: '<p>html body</p>',
    });
    expect(eml).toContain('From: a@example.com');
    expect(eml).toContain('To: b@example.com, c@example.com');
    expect(eml).toContain('Subject: Hi');
    expect(eml).toContain('Content-Type: multipart/alternative');
    expect(eml).toContain('text/plain');
    expect(eml).toContain('text/html');
    expect(eml).toContain('plain body');
  });

  it('RFC 2047-encodes non-ASCII subjects', () => {
    const eml = buildEml({ from: 'a@x.com', to: ['b@x.com'], subject: 'Grüße', text: 'hi' });
    expect(eml).toMatch(/Subject: =\?UTF-8\?B\?/);
  });

  it('throws without a body', () => {
    expect(() => buildEml({ from: 'a@x.com', to: ['b@x.com'], subject: 's' })).toThrow(/body/);
  });
});
