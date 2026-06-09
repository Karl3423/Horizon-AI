import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { decodeText, encodeText } from './encode-utils.js';

const Input = z
  .object({
    operation: z.enum(['encode', 'decode']),
    encoding: z.enum(['base64', 'base64url', 'hex', 'url']).default('base64'),
    input: z.string().max(20_000_000),
  })
  .strict();

const Output = z
  .object({
    result: z.string(),
    operation: z.enum(['encode', 'decode']),
    encoding: z.string(),
    length: z.number().int().nonnegative(),
  })
  .strict();

export const DataEncodeTool = defineTool({
  id: 'data.encode',
  name: 'Encode / Decode Text',
  description:
    'Encodes or decodes a string using base64, base64url, hex, or URL-component encoding. Set `operation` to "encode" (UTF-8 text → encoded) or "decode" (encoded → UTF-8 text). Useful for inspecting tokens, embedding binary-safe payloads, or building data URIs.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    const result =
      input.operation === 'encode'
        ? encodeText(input.input, input.encoding)
        : decodeText(input.input, input.encoding);
    return {
      result,
      operation: input.operation,
      encoding: input.encoding,
      length: result.length,
    };
  },
});
