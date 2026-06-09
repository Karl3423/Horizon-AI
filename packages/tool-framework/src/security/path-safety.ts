/**
 * Path-safety guard for workspace-relative paths. Tools accept user/LLM
 * supplied paths; this rejects anything that could escape the workspace
 * root (absolute paths, drive letters, parent traversal, null bytes).
 */

export class UnsafePathError extends Error {
  constructor(
    public readonly path: string,
    public readonly reason: string,
  ) {
    super(`Unsafe path "${path}": ${reason}`);
    this.name = 'UnsafePathError';
  }
}

const MAX_PATH_LENGTH = 4096;

/**
 * Validate a workspace-relative path. Returns the path unchanged on success
 * so it can be used inline (`writeFile(assertSafeRelPath(p), …)`).
 */
export function assertSafeRelPath(p: unknown): string {
  if (typeof p !== 'string') throw new UnsafePathError(String(p), 'not a string');
  if (p.length === 0) throw new UnsafePathError(p, 'empty path');
  if (p.length > MAX_PATH_LENGTH) throw new UnsafePathError(p, 'path too long');
  if (p.includes('\0')) throw new UnsafePathError(p, 'null byte');
  if (p.startsWith('/') || p.startsWith('\\')) {
    throw new UnsafePathError(p, 'absolute path not allowed');
  }
  // Windows drive letter (e.g. C:\) or UNC-ish prefixes.
  if (/^[a-zA-Z]:/.test(p)) throw new UnsafePathError(p, 'drive letter not allowed');
  if (p.startsWith('~')) throw new UnsafePathError(p, 'home expansion not allowed');

  const segments = p.split(/[\\/]+/);
  for (const seg of segments) {
    if (seg === '..') throw new UnsafePathError(p, 'parent traversal not allowed');
  }
  return p;
}

export function isSafeRelPath(p: unknown): p is string {
  try {
    assertSafeRelPath(p);
    return true;
  } catch {
    return false;
  }
}
