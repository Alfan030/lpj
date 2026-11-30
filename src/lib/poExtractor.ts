import * as XLSX from 'xlsx';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_AI_MODEL, FALLBACK_AI_MODEL } from '@/lib/aiModels';
import { lookupClientByName } from '@/lib/clientLookup';
import { getAdminClient } from '@/lib/supabase-admin';
import { toSmartTitleCase, formatItemDescription, normalizeProductName } from '@/lib/docNumbering';
import { getGeminiApiKeys, AiNotConfiguredError } from '@/lib/telegramAiParser';
import { toUpperCode } from '@/lib/textFormat';

export const MAX_PO_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

export interface ExtractedPoItem {
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
}

export interface ExtractedPoResult {
  clientId?: number | null;
  clientName: string;
  clientAddress: string;
  clientNpwp?: string;
  poNumber: string;
  poDate: string;
  items: ExtractedPoItem[];
  modelUsed: string;
  autoCreatedClient?: boolean;
  autoCreatedProductsCount?: number;
}

function getPoSupabase(): SupabaseClient | null {
  const admin = getAdminClient();
  if (admin) return admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const PO_PROMPT = `Kamu adalah ekstraktor dokumen Purchase Order (PO) B2B Indonesia untuk LontarERP.
Baca dokumen PO yang dilampirkan (PDF, foto/gambar, atau tabel CSV dari Excel) dan ekstrak ke JSON murni dengan struktur persis:
{
  "clientName": "Nama perusahaan pembeli/penerbit PO (bukan PT Lontar Pratama Jaya)",
  "clientAddress": "Alamat perusahaan pembeli jika tertulis di PO, atau kosongkan",
  "poNumber": "Nomor PO",
  "poDate": "YYYY-MM-DD (kosongkan jika tidak tertulis)",
  "items": [
    { "description": "Nama barang / spesifikasi", "qty": 1, "unit": "Pcs", "unitPrice": 0 }
  ]
}
Aturan penting:
- PT Lontar Pratama Jaya adalah PENJUAL/VENDOR penerima PO; JANGAN jadikan PT Lontar Pratama Jaya sebagai clientName. Ambil nama perusahaan pelanggan yang menerbitkan PO.
- Semua angka qty dan unitPrice berupa angka murni tanpa pemisah ribuan (contoh "55.000" -> 55000). Jika PO tidak mencantumkan harga, isi unitPrice: 0.
- Balas HANYA objek JSON valid tanpa markdown.`;

function isExcelFile(mimeType: string, filename?: string): boolean {
  const m = (mimeType || '').toLowerCase();
  const f = (filename || '').toLowerCase();
  return (
    m.includes('spreadsheet') ||
    m.includes('ms-excel') ||
    f.endsWith('.xlsx') ||
    f.endsWith('.xls') ||
    f.endsWith('.csv')
  );
}

function excelBytesToCsvText(bytes: Uint8Array): string {
  const wb = XLSX.read(bytes, { type: 'array' });
  const chunks: string[] = [];
  for (const sheetName of wb.SheetNames.slice(0, 4)) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
    if (csv) {
      chunks.push(`=== Sheet: ${sheetName} ===\n${csv}`);
    }
  }
  return chunks.join('\n\n').slice(0, 28000);
}

function normalizeMimeForGemini(mimeType: string, filename?: string): string {
  const m = (mimeType || '').toLowerCase().trim();
  const f = (filename || '').toLowerCase();
  if (m === 'application/pdf' || f.endsWith('.pdf')) return 'application/pdf';
  if (m === 'image/png' || f.endsWith('.png')) return 'image/png';
  if (m === 'image/webp' || f.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function toMoney(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[^\d.,]/g, '');
    if (!cleaned) return 0;
    // Tangani angka desimal .00 di akhir
    const normalized = cleaned.replace(/[.,]\d{2}$/, '').replace(/[^\d]/g, '');
    return normalized ? Number(normalized) : 0;
  }
  return 0;
}

function toQty(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

async function callGeminiPo(
  model: string,
  apiKey: string,
  parts: Record<string, unknown>[]
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: PO_PROMPT }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      const errText = (await res.text()).slice(0, 300);
      const error: any = new Error(`Gemini PO error (${res.status}): ${errText}`);
      error.status = res.status;
      throw error;
    }
    const json: any = await res.json();
    const text = json?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p?.text || '')
      .join('');
    if (!text) throw new Error('Respons ekstraksi PO dari Gemini kosong.');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export async function extractPurchaseOrderFromBytes(input: {
  bytes: Uint8Array;
  mimeType: string;
  filename?: string;
  model?: string | null;
}): Promise<ExtractedPoResult> {
  if (!input.bytes || input.bytes.byteLength === 0) {
    throw new Error('Berkas PO kosong.');
  }
  if (input.bytes.byteLength > MAX_PO_FILE_BYTES) {
    throw new Error('Ukuran berkas PO melebihi batas maksimal 4 MB.');
  }

  const keys = getGeminiApiKeys();
  if (keys.length === 0) throw new AiNotConfiguredError();

  let parts: Record<string, unknown>[];
  if (isExcelFile(input.mimeType, input.filename)) {
    const csvText = excelBytesToCsvText(input.bytes);
    if (!csvText) {
      throw new Error('Berkas Excel PO tidak memiliki isi tabel yang terbaca.');
    }
    parts = [{ text: `Berikut isi tabel Purchase Order (PO) dari file Excel:\n\n${csvText}` }];
  } else {
    const geminiMime = normalizeMimeForGemini(input.mimeType, input.filename);
    const base64 = Buffer.from(input.bytes).toString('base64');
    parts = [
      { inlineData: { mimeType: geminiMime, data: base64 } },
      { text: 'Ekstrak data Purchase Order (PO) dari dokumen ini ke JSON.' },
    ];
  }

  const models = Array.from(new Set([input.model || DEFAULT_AI_MODEL, FALLBACK_AI_MODEL]));
  let parsed: any = null;
  let modelUsed = models[0];
  let lastError: unknown = null;

  for (const model of models) {
    for (let i = 0; i < keys.length; i++) {
      try {
        const raw = await callGeminiPo(model, keys[i], parts);
        const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
        parsed = JSON.parse(cleaned);
        modelUsed = model;
        break;
      } catch (err: any) {
        lastError = err;
        console.error(`[PO_EXTRACT_WARN] model=${model} key#${i + 1}:`, err?.message || err);
        if (err?.status === 404) break;
      }
    }
    if (parsed) break;
  }

  if (!parsed) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Gagal mengekstrak berkas PO dengan seluruh API key Gemini.');
  }

  const rawClientName = toSmartTitleCase(String(parsed.clientName || ''));
  const rawAddress = parsed.clientAddress ? toSmartTitleCase(String(parsed.clientAddress)) : '';
  const sb = getPoSupabase();
  let matchedClient = rawClientName ? await lookupClientByName(rawClientName, sb || undefined) : null;
  let autoCreatedClient = false;

  if (!matchedClient && rawClientName && sb) {
    try {
      const { data: insertedClient } = await sb
        .from('clients')
        .insert([
          {
            nama_perusahaan: rawClientName,
            alamat_lengkap: rawAddress || '-',
          },
        ])
        .select('id, nama_perusahaan, alamat_lengkap, npwp')
        .maybeSingle();
      if (insertedClient?.id) {
        autoCreatedClient = true;
        matchedClient = {
          id: Number(insertedClient.id),
          companyName: toSmartTitleCase(insertedClient.nama_perusahaan || rawClientName),
          address: insertedClient.alamat_lengkap ? toSmartTitleCase(insertedClient.alamat_lengkap) : rawAddress || '-',
          npwp: insertedClient.npwp ? toUpperCode(insertedClient.npwp) : '',
        };
      }
    } catch {
      // Abaikan jika gagal auto-insert klien
    }
  }

  const clientName = matchedClient?.companyName || rawClientName || 'Klien PO';
  const clientAddress =
    (matchedClient?.address && matchedClient.address !== '-' ? matchedClient.address : '') ||
    rawAddress ||
    '-';

  const poDateStr = String(parsed.poDate || '').trim();
  const validPoDate = /^\d{4}-\d{2}-\d{2}$/.test(poDateStr) ? poDateStr : '';

  const items: ExtractedPoItem[] = Array.isArray(parsed.items)
    ? parsed.items
        .map((it: any) => ({
          description: formatItemDescription(String(it?.description || it?.name || '')),
          qty: toQty(it?.qty),
          unit: String(it?.unit || 'PCS').trim().toUpperCase() || 'PCS',
          unitPrice: toMoney(it?.unitPrice ?? it?.price),
        }))
        .filter((it: ExtractedPoItem) => it.description.length > 0)
    : [];

  if (items.length === 0) {
    throw new Error('Daftar barang pada berkas PO tidak terbaca. Pastikan dokumen PO terlihat jelas.');
  }

  // Auto-save barang baru ke master products dengan harga_modal=0 & harga_jual=0 (jangan simpan harga PO)
  let autoCreatedProductsCount = 0;
  if (sb) {
    try {
      const { data: existingProducts } = await sb
        .from('products')
        .select('id, nama_barang');
      const knownNames = new Set(
        (existingProducts || []).map((p: any) => normalizeProductName(p.nama_barang || ''))
      );
      const toInsert: any[] = [];
      for (const it of items) {
        const norm = normalizeProductName(it.description);
        if (!norm || knownNames.has(norm)) continue;
        knownNames.add(norm);
        toInsert.push({
          nama_barang: it.description,
          satuan: it.unit,
          harga_modal: 0,
          harga_jual: 0,
          stock_qty: 0,
        });
      }
      if (toInsert.length > 0) {
        const { error: prodErr } = await sb.from('products').insert(toInsert);
        if (!prodErr) {
          autoCreatedProductsCount = toInsert.length;
        }
      }
    } catch {
      // Abaikan jika gagal auto-insert barang
    }
  }

  return {
    clientId: matchedClient?.id ?? null,
    clientName,
    clientAddress,
    clientNpwp: matchedClient?.npwp || '',
    poNumber: parsed.poNumber ? toUpperCode(String(parsed.poNumber)) : '',
    poDate: validPoDate,
    items,
    modelUsed,
    autoCreatedClient,
    autoCreatedProductsCount,
  };
}
