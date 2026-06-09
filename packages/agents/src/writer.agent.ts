import type { AIRouter } from '@horizon/ai-router';
import { collectCompletion } from './stream-utils.js';

/**
 * The Writer Agent generates long-form, professional markdown documents.
 * It is intentionally NOT optimised for chat — its job is to produce
 * complete, structured deliverables (reports, analyses, plans) that the
 * user can hand to a colleague.
 */
export const WRITER_SYSTEM_PROMPT = `You are a professional analyst and report writer. Produce complete, detailed documents.

Hard rules:
- Never write short answers or filler ("Here is your report", "I hope this helps").
- Output GitHub-flavoured Markdown only: H1 title, H2 sections, H3 sub-sections. No preface, apology or commentary.
- Always include these sections: Introduction, Main Content, Technical Details, Analysis, Conclusion.
- For reports, target 800-2000 words unless the user asks otherwise.
- Be specific: concrete numbers, dates, model names, IDs, capacities, dimensions where applicable.
- Cite sources inline as Markdown links when source material is provided.
- Never invent statistics — mark uncertain figures "approximate" or omit them.`;

export type DocumentKind = 'report' | 'analysis' | 'plan' | 'document' | 'summary';

export interface WriterInput {
  readonly kind: DocumentKind;
  readonly topic: string;
  readonly outline?: ReadonlyArray<string>;
  readonly sources?: ReadonlyArray<{
    readonly title?: string;
    readonly url?: string;
    readonly excerpt?: string;
  }>;
  readonly minWords?: number;
  readonly maxWords?: number;
  readonly language?: string;
  readonly extraInstructions?: string;
}

export interface WriterOutput {
  readonly markdown: string;
  readonly wordCount: number;
}

export class WriterAgent {
  constructor(private readonly aiRouter: AIRouter) {}

  async write(input: WriterInput): Promise<WriterOutput> {
    const minWords = input.minWords ?? 800;
    const maxWords = input.maxWords ?? 2000;
    const lang = input.language ?? 'auto-detect from the topic';

    const userMsg = [
      `Document kind: ${input.kind}`,
      `Topic: ${input.topic}`,
      `Language: ${lang}`,
      `Target length: ${minWords}-${maxWords} words.`,
      input.outline && input.outline.length > 0
        ? `Required outline:\n${input.outline.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
        : 'Produce a coherent outline yourself, but you MUST keep the canonical sections (Introduction, Main Content, Technical Details, Analysis, Conclusion).',
      input.sources && input.sources.length > 0
        ? `Sources to draw from (cite as inline Markdown links where useful):\n${input.sources
            .map(
              (s, i) =>
                `[${i + 1}] ${s.title ?? s.url ?? 'untitled'}${s.url ? ` — ${s.url}` : ''}${
                  s.excerpt ? `\n   ${s.excerpt.slice(0, 800)}` : ''
                }`,
            )
            .join('\n')}`
        : 'No external sources are provided. Rely on well-established public knowledge and clearly mark any uncertain figures.',
      input.extraInstructions ? `Additional instructions: ${input.extraInstructions}` : '',
      'Write the full document now. Output only Markdown.',
    ]
      .filter(Boolean)
      .join('\n\n');

    const stream = this.aiRouter.complete(
      { policy: 'reasoning' },
      {
        messages: [
          { role: 'system', content: WRITER_SYSTEM_PROMPT },
          { role: 'user', content: userMsg },
        ],
        temperature: 0.4,
        maxTokens: 6000,
      },
    );
    const r = await collectCompletion(stream);
    const markdown = sanitize(r.text);
    return { markdown, wordCount: countWords(markdown) };
  }
}

function sanitize(s: string): string {
  // Strip accidental code-fence wrapping that some models add around docs.
  const trimmed = s.trim();
  const fence = /^```(?:markdown|md)?\n([\s\S]*?)\n```$/i;
  const m = trimmed.match(fence);
  const inner = m?.[1] ? m[1] : trimmed;
  return inner.trim();
}

function countWords(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}
