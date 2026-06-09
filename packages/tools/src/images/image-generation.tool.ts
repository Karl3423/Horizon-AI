import { extname } from 'node:path';
import type { AIRouter } from '@horizon/ai-router';
import { defineTool } from '@horizon/tool-framework';
import type { Tool } from '@horizon/tool-framework';
import { z } from 'zod';

const StyleEnum = z.enum([
  'logo',
  'icon',
  'poster',
  'banner',
  'illustration',
  'photo',
  'concept-art',
  'marketing',
  'social',
  'none',
]);

const InputSchema = z.object({
  prompt: z.string().min(3).max(2000),
  outputPath: z.string().min(1).max(512).default('image.png'),
  style: StyleEnum.default('none'),
  size: z.enum(['1024x1024', '1024x1536', '1536x1024', 'auto']).default('1024x1024'),
  quality: z.enum(['low', 'medium', 'high', 'auto']).default('high'),
  background: z.enum(['transparent', 'opaque', 'auto']).optional(),
  n: z.number().int().min(1).max(4).default(1),
  /**
   * Optional workspace-relative path to an existing image. When set, the tool
   * routes through OpenAI's `/v1/images/edits` endpoint and edits that image
   * according to the prompt instead of generating from scratch. Used for
   * iterative image refinement ("make it realistic", "different colors").
   */
  referenceImagePath: z.string().min(1).max(512).optional(),
});

const OutputSchema = z.object({
  outputPath: z.string(),
  files: z.array(
    z.object({
      path: z.string(),
      sizeBytes: z.number().int().nonnegative(),
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
    }),
  ),
});

/**
 * Style presets that the planner / user can pick instead of writing a full
 * prompt-engineering string. They are appended to the user's prompt and
 * select a sensible default background where it matters (logos & icons).
 */
const STYLE_PRESETS: Record<string, { suffix: string; background?: 'transparent' | 'opaque' }> = {
  logo: {
    suffix:
      'Style: minimal professional vector logo, clean lines, high contrast, balanced composition, centered, no text artifacts.',
    background: 'transparent',
  },
  icon: {
    suffix:
      'Style: flat app icon, simple geometric shapes, vibrant solid colors, centered subject, rounded square framing, no shadows.',
    background: 'transparent',
  },
  poster: {
    suffix:
      'Style: bold marketing poster, strong typography-friendly negative space, dramatic lighting, vivid color palette, portrait composition.',
  },
  banner: {
    suffix:
      'Style: wide horizontal marketing banner, cinematic composition, leading negative space for headline, professional brand aesthetic.',
  },
  illustration: {
    suffix:
      'Style: editorial illustration, hand-drawn feel, harmonious color palette, expressive subject, clean vector-like rendering.',
  },
  photo: {
    suffix:
      'Style: photorealistic photograph, natural lighting, shallow depth of field, professional camera quality, high detail.',
  },
  'concept-art': {
    suffix:
      'Style: cinematic concept art, dramatic lighting, painterly textures, atmospheric perspective, rich color depth, AAA game aesthetic.',
  },
  marketing: {
    suffix:
      'Style: clean modern marketing graphic, bright friendly palette, high contrast, professional product-photography aesthetic.',
  },
  social: {
    suffix:
      'Style: social media graphic, eye-catching focal point, bright saturated colors, high readability at thumbnail size, square aspect.',
  },
  none: { suffix: '' },
};

function buildPrompt(prompt: string, style: z.infer<typeof StyleEnum>): string {
  const preset = STYLE_PRESETS[style];
  if (!preset || !preset.suffix) return prompt;
  return `${prompt}\n\n${preset.suffix}`;
}

function inferOutputFormat(path: string): 'png' | 'jpeg' | 'webp' {
  const ext = extname(path).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'jpeg';
  if (ext === '.webp') return 'webp';
  return 'png';
}

function inferMimeFromPath(path: string): string {
  const ext = extname(path).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/png';
}

function siblingPath(path: string, idx: number): string {
  if (idx === 1) return path;
  const ext = extname(path);
  const base = ext ? path.slice(0, -ext.length) : path;
  return `${base}_${idx}${ext}`;
}

export function makeImageGenerationTool(aiRouter: AIRouter): Tool {
  return defineTool({
    id: 'image.generate',
    name: 'Generate Image',
    description:
      'Generate or REFINE images using OpenAI gpt-image-1. Saves the result(s) into the task workspace at `outputPath` (default `image.png`; siblings as `image_2.png`, `image_3.png`, … when n>1). Pick a `style` preset (logo/icon/poster/banner/illustration/photo/concept-art/marketing/social) to skip prompt engineering. For ITERATIVE REFINEMENT (e.g. "make it realistic", "different colors", "remove background"), pass `referenceImagePath` pointing to an existing image in the workspace — the tool will route through the OpenAI image-edit endpoint so composition/subject is preserved while the prompt is applied as an edit instruction.',
    category: 'images',
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    permissions: ['fs.read', 'fs.write', 'ai.images'],
    requiresSandbox: false,
    weight: 6,
    async execute(ctx, raw) {
      const input = raw as z.infer<typeof InputSchema>;
      const presetBg = STYLE_PRESETS[input.style]?.background;
      const finalPrompt = buildPrompt(input.prompt, input.style);
      const fmt = inferOutputFormat(input.outputPath);
      const background = input.background ?? presetBg;

      let result:
        | Awaited<ReturnType<typeof aiRouter.editImage>>
        | Awaited<ReturnType<typeof aiRouter.generateImage>>;
      if (input.referenceImagePath) {
        // Refinement path: load reference bytes from the workspace and call
        // the images-edits endpoint so the model preserves composition.
        let refBytes: Uint8Array;
        try {
          const file = await ctx.workspace.readFile(input.referenceImagePath);
          // readFile returns content as a string for text files. Image files
          // are persisted as raw bytes; the LocalWorkspaceAdapter still
          // returns them as utf8 strings via stringification, so we re-read
          // through the resolved path with fs to be safe.
          const { readFile } = await import('node:fs/promises');
          const buf = await readFile(ctx.workspace.resolve(input.referenceImagePath));
          refBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
          void file;
        } catch (err) {
          ctx.log(
            'system',
            `referenceImagePath "${input.referenceImagePath}" not readable, falling back to text-to-image (${String(err)})`,
          );
          refBytes = new Uint8Array(0);
        }

        if (refBytes.byteLength > 0) {
          const refMime = inferMimeFromPath(input.referenceImagePath);
          ctx.log(
            'system',
            `Editing reference image at ${input.referenceImagePath} (${refBytes.byteLength} bytes, ${input.size})…`,
          );
          result = await aiRouter.editImage({
            prompt: finalPrompt,
            images: [
              {
                bytes: refBytes,
                mime: refMime,
                filename: `reference.${refMime.split('/')[1] ?? 'png'}`,
              },
            ],
            size: input.size,
            quality: input.quality,
            n: input.n,
            outputFormat: fmt,
            ...(background && { background }),
          });
        } else {
          ctx.log(
            'system',
            `Generating ${input.n} image(s) (${input.style}, ${input.size}) — fallback text-to-image`,
          );
          result = await aiRouter.generateImage({
            prompt: finalPrompt,
            size: input.size,
            quality: input.quality,
            n: input.n,
            outputFormat: fmt,
            ...(background && { background }),
          });
        }
      } else {
        ctx.log('system', `Generating ${input.n} image(s) (${input.style}, ${input.size})…`);
        result = await aiRouter.generateImage({
          prompt: finalPrompt,
          size: input.size,
          quality: input.quality,
          n: input.n,
          outputFormat: fmt,
          ...(background && { background }),
        });
      }

      const files: Array<{ path: string; sizeBytes: number; width?: number; height?: number }> = [];
      let i = 1;
      for (const img of result.images) {
        const path = siblingPath(input.outputPath, i++);
        await ctx.workspace.writeFile(path, img.bytes);
        files.push({
          path,
          sizeBytes: img.bytes.byteLength,
          ...(img.width && { width: img.width }),
          ...(img.height && { height: img.height }),
        });
        ctx.log('system', `wrote ${path} (${img.bytes.byteLength} bytes)`);
      }

      return {
        outputPath: input.outputPath,
        files,
      };
    },
  }) as Tool;
}
