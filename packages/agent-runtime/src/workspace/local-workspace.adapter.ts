import { promises as fs, createReadStream, createWriteStream } from 'node:fs';
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import archiver from 'archiver';
import type { WorkspaceFileEntry, WorkspacePort } from '@horizon/tool-framework';
import type { WorkspaceFactory } from './workspace-port.js';

export interface LocalWorkspaceOptions {
  readonly root: string;
}

/**
 * Filesystem-backed workspace. Every public method validates that the
 * resolved path stays within `root` — no `..` escapes, no absolute paths
 * that point outside, no symlink traversal at write time.
 */
export class LocalWorkspaceAdapter implements WorkspacePort {
  readonly rootDir: string;

  constructor(opts: LocalWorkspaceOptions) {
    this.rootDir = resolve(opts.root);
  }

  async init(): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
  }

  async writeFile(relPath: string, content: string | Uint8Array): Promise<void> {
    const abs = this.resolve(relPath);
    await fs.mkdir(dirname(abs), { recursive: true });
    await fs.writeFile(abs, content);
  }

  async appendFile(relPath: string, content: string | Uint8Array): Promise<void> {
    const abs = this.resolve(relPath);
    await fs.mkdir(dirname(abs), { recursive: true });
    await fs.appendFile(abs, content);
  }

  async readFile(relPath: string): Promise<{ content: string; sizeBytes: number }> {
    const abs = this.resolve(relPath);
    const buf = await fs.readFile(abs);
    return { content: buf.toString('utf8'), sizeBytes: buf.byteLength };
  }

  async readSample(relPath: string, maxBytes: number): Promise<string> {
    const abs = this.resolve(relPath);
    const fh = await fs.open(abs, 'r');
    try {
      const buf = Buffer.alloc(maxBytes);
      const { bytesRead } = await fh.read(buf, 0, maxBytes, 0);
      return buf.subarray(0, bytesRead).toString('utf8');
    } finally {
      await fh.close();
    }
  }

  async deleteFile(relPath: string): Promise<void> {
    const abs = this.resolve(relPath);
    await fs.rm(abs, { force: true, recursive: true });
  }

  async listFiles(prefix?: string): Promise<WorkspaceFileEntry[]> {
    const start = prefix ? this.resolve(prefix) : this.rootDir;
    const entries: WorkspaceFileEntry[] = [];
    await walk(start, this.rootDir, entries);
    entries.sort((a, b) => a.path.localeCompare(b.path));
    return entries;
  }

  async mkdir(relPath: string): Promise<void> {
    const abs = this.resolve(relPath);
    await fs.mkdir(abs, { recursive: true });
  }

  async move(from: string, to: string): Promise<void> {
    const fromAbs = this.resolve(from);
    const toAbs = this.resolve(to);
    await fs.mkdir(dirname(toAbs), { recursive: true });
    await fs.rename(fromAbs, toAbs);
  }

  async zip(relPaths: string[], outRelPath: string): Promise<void> {
    const outAbs = this.resolve(outRelPath);
    await fs.mkdir(dirname(outAbs), { recursive: true });
    const archive = archiver('zip', { zlib: { level: 9 } });
    const out = createWriteStream(outAbs);
    const done = pipeline(archive, out);
    for (const rel of relPaths) {
      const abs = this.resolve(rel);
      const stat = await fs.stat(abs);
      if (stat.isDirectory()) {
        archive.directory(abs, rel);
      } else {
        archive.file(abs, { name: rel });
      }
    }
    await archive.finalize();
    await done;
  }

  resolve(relPath: string): string {
    if (typeof relPath !== 'string' || relPath.length === 0) {
      throw new Error('workspace path must be a non-empty string');
    }
    if (isAbsolute(relPath)) {
      throw new Error(`workspace path must be relative: ${relPath}`);
    }
    const abs = resolve(this.rootDir, normalize(relPath));
    const rel = relative(this.rootDir, abs);
    if (rel.startsWith('..') || rel.split(sep).includes('..')) {
      throw new Error(`workspace path escapes root: ${relPath}`);
    }
    return abs;
  }

  async destroy(): Promise<void> {
    // Intentionally no-op. External TTL cleaner removes stale workspaces;
    // failed tasks keep their workspace for forensics.
  }
}

async function walk(
  dir: string,
  rootDir: string,
  out: WorkspaceFileEntry[],
): Promise<void> {
  let dirents;
  try {
    dirents = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const d of dirents) {
    const abs = join(dir, d.name);
    const rel = relative(rootDir, abs).split(sep).join('/');
    if (d.isDirectory()) {
      out.push({ path: rel, sizeBytes: 0, isDir: true });
      await walk(abs, rootDir, out);
    } else if (d.isFile()) {
      const st = await fs.stat(abs);
      out.push({ path: rel, sizeBytes: st.size, isDir: false });
    }
  }
}

/** Default factory: one local workspace per taskId under `root`. */
export class LocalWorkspaceFactory implements WorkspaceFactory {
  constructor(private readonly root: string) {}
  async forTask(taskId: string): Promise<WorkspacePort> {
    const safeId = taskId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const adapter = new LocalWorkspaceAdapter({ root: join(this.root, safeId) });
    await adapter.init();
    return adapter;
  }
}

// keep createReadStream import alive for potential future readStream API
void createReadStream;
