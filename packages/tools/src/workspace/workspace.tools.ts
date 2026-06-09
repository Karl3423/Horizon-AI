import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const PathSchema = z.string().min(1).max(1024);

export const WorkspaceCreateFileTool = defineTool({
  id: 'workspace.create_file',
  name: 'Create File',
  description:
    'Create a new file in the task workspace at the given relative path. Use this for the FIRST write of a file (overwrites if exists).',
  category: 'files',
  inputSchema: z.object({
    path: PathSchema,
    content: z.string().default(''),
  }),
  outputSchema: z.object({
    path: z.string(),
    sizeBytes: z.number().int().nonnegative(),
  }),
  permissions: ['fs.write'],
  requiresSandbox: false,
  async execute(ctx, input) {
    await ctx.workspace.writeFile(input.path, input.content);
    return { path: input.path, sizeBytes: Buffer.byteLength(input.content, 'utf8') };
  },
});

export const WorkspaceReadFileTool = defineTool({
  id: 'workspace.read_file',
  name: 'Read File',
  description:
    'Read a text file from the task workspace. Returns full content (truncated at 200KB).',
  category: 'files',
  inputSchema: z.object({ path: PathSchema }),
  outputSchema: z.object({
    path: z.string(),
    content: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  permissions: ['fs.read'],
  requiresSandbox: false,
  async execute(ctx, input) {
    const MAX = 200_000;
    const { content, sizeBytes } = await ctx.workspace.readFile(input.path);
    return {
      path: input.path,
      content: content.length > MAX ? content.slice(0, MAX) : content,
      sizeBytes,
      truncated: content.length > MAX,
    };
  },
});

export const WorkspaceWriteFileTool = defineTool({
  id: 'workspace.write_file',
  name: 'Write File',
  description: 'Write or overwrite a file in the task workspace. Use mode="append" to append.',
  category: 'files',
  inputSchema: z.object({
    path: PathSchema,
    content: z.string(),
    mode: z.enum(['overwrite', 'append']).default('overwrite'),
  }),
  outputSchema: z.object({
    path: z.string(),
    sizeBytes: z.number().int().nonnegative(),
  }),
  permissions: ['fs.write'],
  requiresSandbox: false,
  async execute(ctx, input) {
    if (input.mode === 'append') {
      await ctx.workspace.appendFile(input.path, input.content);
    } else {
      await ctx.workspace.writeFile(input.path, input.content);
    }
    return { path: input.path, sizeBytes: Buffer.byteLength(input.content, 'utf8') };
  },
});

export const WorkspaceDeleteFileTool = defineTool({
  id: 'workspace.delete_file',
  name: 'Delete File',
  description: 'Delete a file or directory in the task workspace.',
  category: 'files',
  inputSchema: z.object({ path: PathSchema }),
  outputSchema: z.object({ path: z.string(), deleted: z.boolean() }),
  permissions: ['fs.write'],
  requiresSandbox: false,
  async execute(ctx, input) {
    await ctx.workspace.deleteFile(input.path);
    return { path: input.path, deleted: true };
  },
});

export const WorkspaceListFilesTool = defineTool({
  id: 'workspace.list_files',
  name: 'List Files',
  description: 'List all files (recursive) in the task workspace, optionally below a prefix.',
  category: 'files',
  inputSchema: z.object({ prefix: z.string().optional() }),
  outputSchema: z.object({
    files: z.array(
      z.object({
        path: z.string(),
        sizeBytes: z.number().int().nonnegative(),
        isDir: z.boolean(),
      }),
    ),
  }),
  permissions: ['fs.read'],
  requiresSandbox: false,
  async execute(ctx, input) {
    const files = await ctx.workspace.listFiles(input.prefix);
    return { files };
  },
});

export const WorkspaceMkdirTool = defineTool({
  id: 'workspace.mkdir',
  name: 'Make Directory',
  description: 'Create a directory (recursively) in the task workspace.',
  category: 'files',
  inputSchema: z.object({ path: PathSchema }),
  outputSchema: z.object({ path: z.string() }),
  permissions: ['fs.write'],
  requiresSandbox: false,
  async execute(ctx, input) {
    await ctx.workspace.mkdir(input.path);
    return { path: input.path };
  },
});

export const WorkspaceMoveFileTool = defineTool({
  id: 'workspace.move_file',
  name: 'Move File',
  description: 'Move/rename a file inside the task workspace.',
  category: 'files',
  inputSchema: z.object({ from: PathSchema, to: PathSchema }),
  outputSchema: z.object({ from: z.string(), to: z.string() }),
  permissions: ['fs.write'],
  requiresSandbox: false,
  async execute(ctx, input) {
    await ctx.workspace.move(input.from, input.to);
    return { from: input.from, to: input.to };
  },
});

export const WorkspaceZipTool = defineTool({
  id: 'workspace.zip',
  name: 'Zip Files',
  description:
    'Zip one or more workspace files/directories into an output archive (also in workspace).',
  category: 'files',
  inputSchema: z.object({
    paths: z.array(PathSchema).min(1),
    output: PathSchema,
  }),
  outputSchema: z.object({ output: z.string() }),
  permissions: ['fs.write'],
  requiresSandbox: false,
  async execute(ctx, input) {
    await ctx.workspace.zip(input.paths, input.output);
    return { output: input.output };
  },
});
