import type { UnifiedDocumentPayload } from '@/lib/unifiedPdfGenerator';
import type { ExtractedPoResult } from '@/lib/poExtractor';

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function downloadPdfByDocId(
  docId: number | string,
  fallbackName?: string
): Promise<void> {
  const res = await fetch(`/api/documents/${encodeURIComponent(String(docId))}/pdf`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Gagal mengunduh PDF (${res.status})`);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackName || `Dokumen-${docId}.pdf`;
  triggerBrowserDownload(blob, filename);
}

export async function downloadExcelByDocId(
  docId: number | string,
  fallbackName?: string
): Promise<void> {
  const res = await fetch(`/api/documents/${encodeURIComponent(String(docId))}/excel`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Gagal mengunduh Excel (${res.status})`);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackName || `Dokumen-${docId}.xlsx`;
  triggerBrowserDownload(blob, filename);
}

export async function downloadDraftPdf(
  payload: UnifiedDocumentPayload,
  fallbackName: string
): Promise<void> {
  const res = await fetch('/api/documents/draft/pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Gagal membuat PDF (${res.status})`);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackName;
  triggerBrowserDownload(blob, filename);
}

export async function downloadDraftExcel(
  payload: UnifiedDocumentPayload,
  fallbackName: string
): Promise<void> {
  const res = await fetch('/api/documents/draft/excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Gagal membuat Excel (${res.status})`);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackName;
  triggerBrowserDownload(blob, filename);
}

export async function archivePdfForDocId(docId: number | string): Promise<void> {
  const res = await fetch(`/api/documents/${encodeURIComponent(String(docId))}/pdf?archive=1`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    console.warn('Gagal mengarsipkan PDF otomatis:', res.status);
  }
}

export async function uploadPoFileForExtract(file: File): Promise<ExtractedPoResult> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/documents/extract-po', {
    method: 'POST',
    body: formData,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.data) {
    throw new Error(json?.error || `Gagal membaca berkas PO (${res.status}).`);
  }
  return json.data as ExtractedPoResult;
}
