import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
  fileName: z.string().default('input.wav'),
  twoStems: z.enum(['vocals', 'drums', 'bass', 'other']).optional(),
});

const Output = z.object({
  stems: z.array(z.object({ name: z.string(), fileId: z.string(), sizeBytes: z.number() })),
});

export const AudioSeparationTool = defineTool({
  id: 'audio.separate',
  name: 'Audio Source Separation',
  description: 'Separates a track into stems (vocals/drums/bass/other) using Demucs.',
  category: 'audio',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.fileName, Buffer.from(input.fileBase64, 'base64'));
    const args = [
      'demucs',
      '-o',
      'separated',
      ...(input.twoStems ? ['--two-stems', input.twoStems] : []),
      input.fileName,
    ];
    ctx.log('system', `Running ${args.join(' ')}…`);
    const res = await ctx.sandbox.exec(args);
    if (res.exitCode !== 0) throw new Error(`Demucs failed: ${res.stderr.slice(-400)}`);
    const stems: Array<{ name: string; fileId: string; sizeBytes: number }> = [];
    const baseName = input.fileName.replace(/\.[^.]+$/, '');
    const candidates = input.twoStems
      ? [input.twoStems, `no_${input.twoStems}`]
      : ['vocals', 'drums', 'bass', 'other'];
    for (const stem of candidates) {
      try {
        const buf = await ctx.sandbox.readFile(`separated/htdemucs/${baseName}/${stem}.wav`);
        const reg = await ctx.registerOutputFile({
          name: `${baseName}-${stem}.wav`,
          mime: 'audio/wav',
          body: buf,
        });
        stems.push({ name: stem, fileId: reg.fileId, sizeBytes: reg.sizeBytes });
      } catch {
        /* stem missing — skip */
      }
    }
    return { stems };
  },
});
