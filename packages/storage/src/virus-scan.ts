/**
 * Pluggable virus-scan hook. Default implementation is a no-op; production
 * deployments wire in ClamAV or a SaaS scanner (e.g., VirusTotal API).
 */

export interface VirusScanResult {
  readonly clean: boolean;
  readonly threat?: string;
  readonly scanner: string;
}

export interface VirusScanner {
  scan(buffer: Buffer, opts?: { filename?: string }): Promise<VirusScanResult>;
}

export class NoopVirusScanner implements VirusScanner {
  async scan(): Promise<VirusScanResult> {
    return { clean: true, scanner: 'noop' };
  }
}

/**
 * ClamAV stub — wired to TCP socket of clamd in production.
 * Replace with a working client once a clamd is deployed.
 */
export class ClamavStub implements VirusScanner {
  constructor(_opts: { host: string; port: number }) {}
  async scan(): Promise<VirusScanResult> {
    return { clean: true, scanner: 'clamav-stub' };
  }
}
