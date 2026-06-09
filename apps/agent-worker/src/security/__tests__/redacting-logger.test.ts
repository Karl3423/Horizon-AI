import { describe, expect, it } from 'vitest';
import { type StreamLogEvent, redactLogEvent } from '../redacting-logger.js';

describe('redactLogEvent', () => {
  it('masks a bearer token in a streamed chunk', () => {
    const event: StreamLogEvent = {
      stepId: 's1',
      stream: 'stdout',
      chunk: 'calling api with Authorization: Bearer sk-abcdef0123456789ABCDEF',
      at: '2026-01-01T00:00:00.000Z',
    };
    const out = redactLogEvent(event);
    expect(out.chunk).not.toContain('sk-abcdef0123456789ABCDEF');
    expect(out.chunk).toContain('«redacted»');
    expect(out.stepId).toBe('s1');
    expect(out.stream).toBe('stdout');
  });

  it('masks api_key=value pairs while preserving the rest of the line', () => {
    const out = redactLogEvent({
      stepId: null,
      stream: 'stderr',
      chunk: 'request failed url=https://api.example.com?api_key=supersecretvalue123',
      at: 'now',
    });
    expect(out.chunk).not.toContain('supersecretvalue123');
    expect(out.chunk).toContain('url=https://api.example.com');
  });

  it('leaves a clean chunk untouched', () => {
    const out = redactLogEvent({
      stepId: 's2',
      stream: 'system',
      chunk: 'tool internet.scrape ok (12ms)',
      at: 'now',
    });
    expect(out.chunk).toBe('tool internet.scrape ok (12ms)');
  });
});
