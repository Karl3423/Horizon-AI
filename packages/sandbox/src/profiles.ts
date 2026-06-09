import type { SandboxSpec } from './provider.js';

/**
 * Named profiles centralize resource & network policy decisions
 * so they can be tweaked operationally without touching tool code.
 */

export const PROFILES = {
  'code-execution': {
    profile: 'code-execution',
    limits: { memoryMb: 1024, cpus: 1, pids: 256, tmpfsMb: 512, timeoutMs: 60_000 },
    network: 'none',
  },
  'media-processing': {
    profile: 'media-processing',
    limits: { memoryMb: 4096, cpus: 2, pids: 512, tmpfsMb: 2048, timeoutMs: 600_000 },
    network: 'none',
  },
  'web-browsing': {
    profile: 'web-browsing',
    limits: { memoryMb: 2048, cpus: 1, pids: 512, tmpfsMb: 1024, timeoutMs: 120_000 },
    network: 'egress-allowlist',
  },
  'data-analysis': {
    profile: 'data-analysis',
    limits: { memoryMb: 4096, cpus: 2, pids: 256, tmpfsMb: 2048, timeoutMs: 300_000 },
    network: 'none',
  },
} as const satisfies Record<
  string,
  Omit<SandboxSpec, 'baseImage' | 'env' | 'workspaceFiles' | 'labels'>
>;

export type ProfileName = keyof typeof PROFILES;

export function getProfile(name: ProfileName): SandboxSpec {
  return PROFILES[name] as unknown as SandboxSpec;
}
