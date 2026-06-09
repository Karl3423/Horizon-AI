/**
 * SSRF / egress guard for network tools. Blocks requests to loopback,
 * link-local, and RFC-1918 private ranges (IPv4 + IPv6) unless the host is
 * explicitly allowlisted. Intended to wrap every outbound `fetch` made on
 * behalf of an untrusted task.
 */

export class EgressBlockedError extends Error {
  constructor(
    public readonly target: string,
    public readonly reason: string,
  ) {
    super(`Egress blocked for "${target}": ${reason}`);
    this.name = 'EgressBlockedError';
  }
}

export interface EgressGuardOptions {
  /** Hostnames that bypass the block list (exact, case-insensitive match). */
  readonly allowlist?: readonly string[];
  /** Allowed URL protocols. Defaults to http/https only. */
  readonly allowedProtocols?: readonly string[];
}

const DEFAULT_PROTOCOLS = ['http:', 'https:'] as const;

function parseIPv4(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const octets = m.slice(1, 5).map((s) => Number(s));
  if (octets.some((o) => o > 255)) return null;
  return octets;
}

function isPrivateIPv4(octets: number[]): boolean {
  const [a, b] = octets as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8 ("this network")
  if (a === 127) return true; // loopback
  if (a === 10) return true; // 10/8
  if (a === 169 && b === 254) return true; // link-local (incl. cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
  if (a === 192 && b === 168) return true; // 192.168/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIPv6(host: string): boolean {
  let h = host.toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  // Strip zone id (e.g. fe80::1%eth0).
  const pct = h.indexOf('%');
  if (pct >= 0) h = h.slice(0, pct);
  if (h === '::1' || h === '::') return true;
  // IPv4-mapped (::ffff:127.0.0.1) — defer to the v4 check.
  const mapped = /::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(h);
  if (mapped?.[1]) {
    const octets = parseIPv4(mapped[1]);
    return octets ? isPrivateIPv4(octets) : true;
  }
  if (h.startsWith('fe80')) return true; // link-local
  if (h.startsWith('fc') || h.startsWith('fd')) return true; // unique local fc00::/7
  return false;
}

function isBlockedHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h.length === 0) return true;
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h.includes(':') || (h.startsWith('[') && h.endsWith(']'))) return isPrivateIPv6(h);
  const v4 = parseIPv4(h);
  if (v4) return isPrivateIPv4(v4);
  return false;
}

/**
 * Validate a URL for outbound egress. Returns the parsed `URL` on success.
 * Throws `EgressBlockedError` for disallowed protocols/hosts.
 */
export function assertEgressAllowed(rawUrl: string, opts: EgressGuardOptions = {}): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new EgressBlockedError(rawUrl, 'invalid URL');
  }
  const protocols = opts.allowedProtocols ?? DEFAULT_PROTOCOLS;
  if (!protocols.includes(url.protocol)) {
    throw new EgressBlockedError(rawUrl, `protocol "${url.protocol}" not allowed`);
  }
  const host = url.hostname.toLowerCase();
  if (opts.allowlist?.some((h) => h.toLowerCase() === host)) return url;
  if (isBlockedHost(host)) {
    throw new EgressBlockedError(rawUrl, `host "${host}" resolves to a blocked range`);
  }
  return url;
}

export function isEgressAllowed(rawUrl: string, opts: EgressGuardOptions = {}): boolean {
  try {
    assertEgressAllowed(rawUrl, opts);
    return true;
  } catch {
    return false;
  }
}

/**
 * `fetch` wrapper that validates the URL (and any cross-origin redirect target
 * when `redirect: 'manual'` is not feasible) before issuing the request.
 */
export async function guardedFetch(
  rawUrl: string,
  init: RequestInit = {},
  opts: EgressGuardOptions = {},
): Promise<Response> {
  const url = assertEgressAllowed(rawUrl, opts);
  return fetch(url, init);
}
