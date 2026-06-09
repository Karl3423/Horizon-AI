import { describe, expect, it } from 'vitest';
import { fillPlaceholders, isTextPart, resolvePath } from '../documents/docx-template-utils.js';

describe('resolvePath', () => {
  it('resolves dotted paths', () => {
    expect(resolvePath({ a: { b: { c: 5 } } }, 'a.b.c')).toBe(5);
    expect(resolvePath({ a: 1 }, 'a.b')).toBeUndefined();
  });
});

describe('fillPlaceholders', () => {
  const xml = '<w:t>Dear {{customer.name}}, total {{total}}.</w:t>';

  it('substitutes values and counts replacements', () => {
    const out = fillPlaceholders(xml, { customer: { name: 'Sam' }, total: 99 });
    expect(out.xml).toBe('<w:t>Dear Sam, total 99.</w:t>');
    expect(out.replaced).toBe(2);
    expect(out.missing).toEqual([]);
  });

  it('xml-escapes substituted values', () => {
    const out = fillPlaceholders('<w:t>{{v}}</w:t>', { v: 'a & b <c>' });
    expect(out.xml).toBe('<w:t>a &amp; b &lt;c&gt;</w:t>');
  });

  it('keeps missing tokens by default and tracks them', () => {
    const out = fillPlaceholders(xml, { customer: { name: 'Sam' } });
    expect(out.xml).toContain('{{total}}');
    expect(out.missing).toEqual(['total']);
    expect(out.replaced).toBe(1);
  });

  it('blanks missing tokens when onMissing=empty', () => {
    const out = fillPlaceholders('<w:t>{{x}}</w:t>', {}, 'empty');
    expect(out.xml).toBe('<w:t></w:t>');
  });

  it('throws when onMissing=error', () => {
    expect(() => fillPlaceholders('{{x}}', {}, 'error')).toThrow(/Missing template value/);
  });
});

describe('isTextPart', () => {
  it('matches document/header/footer parts only', () => {
    expect(isTextPart('word/document.xml')).toBe(true);
    expect(isTextPart('word/header1.xml')).toBe(true);
    expect(isTextPart('word/footer2.xml')).toBe(true);
    expect(isTextPart('word/styles.xml')).toBe(false);
    expect(isTextPart('[Content_Types].xml')).toBe(false);
  });
});
