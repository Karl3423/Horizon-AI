import { z } from 'zod';
import { defineTool } from '@horizon/tool-framework';

const Input = z.object({
  text: z.string().min(1).max(50_000),
});

const Output = z.object({ text: z.string() });

/**
 * The "do nothing more" tool — used by the Planner when a single
 * direct reply is the most appropriate response (chit-chat, summary, etc.).
 */
export const ReplyTool = defineTool({
  id: 'reply.text',
  name: 'Direct Reply',
  description: 'Returns a direct textual reply to the user without further tool calls.',
  category: 'system',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    return { text: input.text };
  },
});
