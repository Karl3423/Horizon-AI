'use client';

import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { api } from '@/lib/api';
import type { FileDto } from '@horizon/shared-types';
import {
  Download,
  FileBox,
  FileCode,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Presentation,
  Share2,
} from 'lucide-react';
import { useEffect, useState } from 'react';

export function FileCard({ file }: { file: FileDto }) {
  const [downloading, setDownloading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const isImage = file.mime.startsWith('image/');

  useEffect(() => {
    let cancelled = false;
    if (!isImage) return;
    (async () => {
      try {
        const meta = await api.getFile(file.id, true);
        if (!cancelled && meta.downloadUrl) setPreviewUrl(meta.downloadUrl);
      } catch {
        // ignore — fall back to icon
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isImage, file.id]);

  async function download() {
    setDownloading(true);
    try {
      const meta = await api.getFile(file.id, true);
      if (meta.downloadUrl) window.open(meta.downloadUrl, '_blank', 'noopener');
    } finally {
      setDownloading(false);
    }
  }

  async function share() {
    const meta = await api.getFile(file.id, true);
    if (!meta.downloadUrl) return;
    if (navigator.share) {
      await navigator.share({ title: file.name, url: meta.downloadUrl }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(meta.downloadUrl);
      alert('Download link copied to clipboard');
    }
  }

  return (
    <Card className="overflow-hidden">
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: preview thumbnail mirrors the download button below */}
      <div
        onClick={download}
        className="aspect-[4/3] w-full cursor-pointer bg-muted/50 flex items-center justify-center overflow-hidden"
      >
        {isImage && previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt={file.name} className="w-full h-full object-contain" />
        ) : (
          <FileTypeIcon mime={file.mime} name={file.name} />
        )}
      </div>
      <CardContent className="p-3 flex gap-2 items-center">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate">{file.name}</div>
          <div className="text-xs text-muted-foreground truncate">
            {prettyType(file.mime, file.name)} · {formatBytes(file.sizeBytes)}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button variant="ghost" size="icon" onClick={share} aria-label="Share">
            <Share2 className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={download}
            disabled={downloading}
            aria-label="Download"
          >
            <Download className="size-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function FileTypeIcon({ mime, name }: { mime: string; name: string }) {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const cls = 'size-12 opacity-60';
  if (mime.startsWith('image/')) return <ImageIcon className={cls} />;
  if (mime === 'application/pdf' || ext === 'pdf') return <FileText className={cls} />;
  if (
    ext === 'docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  )
    return <FileText className={cls} />;
  if (
    ext === 'xlsx' ||
    ext === 'csv' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'text/csv'
  )
    return <FileSpreadsheet className={cls} />;
  if (
    ext === 'pptx' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  )
    return <Presentation className={cls} />;
  if (ext === 'zip' || ext === 'tar' || ext === 'gz') return <FileBox className={cls} />;
  if (
    ['py', 'js', 'ts', 'tsx', 'jsx', 'rs', 'go', 'java', 'sh', 'json', 'yaml', 'yml'].includes(ext)
  )
    return <FileCode className={cls} />;
  return <FileIcon className={cls} />;
}

function prettyType(mime: string, name: string): string {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext) return ext.toUpperCase();
  const sub = mime.split('/')[1];
  return sub ? sub.toUpperCase() : mime;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
