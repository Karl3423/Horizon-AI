import type { AIRouter } from '@horizon/ai-router';
import { ToolRegistry } from '@horizon/tool-framework';
import { describe, expect, it } from 'vitest';
import { registerAllTools } from '../register-all.js';

const WAVE3_IDS = [
  'data.encode',
  'data.hash_text',
  'data.jwt_decode',
  'data.uuid',
  'data.yaml',
  'data.xml',
  'data.toml',
  'data.excel.read',
  'datetime.convert',
  'datetime.diff',
  'datetime.add',
  'generate.password',
  'generate.slug',
  'generate.lorem',
  'generate.qrcode',
  'generate.barcode',
  'text.case',
  'text.wordcount',
  'document.ical.create',
  'document.vcard.create',
  'document.eml.create',
  'image.metadata',
  'image.compress',
  'image.palette',
];

describe('Wave-3 tool registration', () => {
  const registry = new ToolRegistry();
  registerAllTools(registry);

  it('registers every new Wave-3 tool', () => {
    for (const id of WAVE3_IDS) expect(registry.get(id), id).not.toBeNull();
  });

  it('assigns each Wave-3 tool a valid category and strict schemas', () => {
    const valid = new Set([
      'documents',
      'files',
      'audio',
      'images',
      'video',
      'code',
      'internet',
      'data',
      'system',
    ]);
    for (const id of WAVE3_IDS) {
      const tool = registry.get(id)!;
      expect(valid.has(tool.category), `${id} category ${tool.category}`).toBe(true);
      expect(tool.inputSchema).toBeDefined();
      expect(tool.outputSchema).toBeDefined();
      expect(typeof tool.description).toBe('string');
    }
  });

  it('registers text.translate only when an AIRouter is provided', () => {
    const without = new ToolRegistry();
    registerAllTools(without);
    expect(without.get('text.translate')).toBeNull();

    const withRouter = new ToolRegistry();
    registerAllTools(withRouter, {
      aiRouter: { hasImageGeneration: false } as unknown as AIRouter,
    });
    expect(withRouter.get('text.translate')).not.toBeNull();
  });
});
