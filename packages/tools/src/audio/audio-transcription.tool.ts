import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
  fileName: z.string().default('audio.wav'),
  language: z.string().optional(),
  model: z.string().default('base'),
});

const Output = z.object({
  text: z.string(),
  language: z.string().nullable(),
  segments: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })).default([]),
});

export const AudioTranscriptionTool = defineTool({
  id: 'audio.transcribe',
  name: 'Audio Transcription',
  description: 'Transcribes audio to text using OpenAI Whisper inside the sandbox.',
  category: 'audio',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.fileName, Buffer.from(input.fileBase64, 'base64'));
    const cmd = [
      'whisper',
      input.fileName,
      '--model',
      input.model,
      '--output_format',
      'json',
      ...(input.language ? ['--language', input.language] : []),
    ];
    ctx.log('system', `Running whisper (model=${input.model})…`);
    const res = await ctx.sandbox.exec(cmd, { maxOutputBytes: 200_000 });
    if (res.exitCode !== 0) {
      throw new Error(`Whisper failed: ${res.stderr.slice(-400)}`);
    }
    const jsonName = `${input.fileName.replace(/\.[^.]+$/, '')}.json`;
    let parsed: {
      text?: string;
      language?: string;
      segments?: Array<{ start: number; end: number; text: string }>;
    } = {};
    try {
      const out = await ctx.sandbox.readFile(jsonName);
      parsed = JSON.parse(out.toString('utf8'));
    } catch {
      parsed = { text: res.stdout };
    }
    return {
      text: parsed.text ?? '',
      language: parsed.language ?? null,
      segments: parsed.segments ?? [],
    };
  },
});
