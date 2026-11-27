import { promises as fs } from 'fs';
import path from 'path';
import { PDFDocument, PDFImage, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import { DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { terbilangRupiah } from '@/lib/terbilang';

export type UnifiedDocType = 'invoice' | 'surat_jalan' | 'penawaran';

export interface UnifiedLineItem {
  description: string;
  qty: number;
  unit?: string;
  unitPrice: number;
  itemDiscount?: number;
  notes?: string;
  isLuxuryGoods?: boolean;
}

export interface CompanyBrandingAssets {
  companyName: string;
  address: string;
  phone: string;
  email: string;
  directorName: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  isPkp: boolean;
  letterheadUrl: string;
  signatureUrl: string;
  stampUrl: string;
  letterheadBytes?: Uint8Array | null;
  logoBytes?: Uint8Array | null;
  signatureBytes?: Uint8Array | null;
  stampBytes?: Uint8Array | null;
  letterheadDataUri?: string | null;
  logoDataUri?: string | null;
  signatureDataUri?: string | null;
  stampDataUri?: string | null;
}

export interface UnifiedDocumentPayload {
  docType: UnifiedDocType;
  docNumber: string;
  docDate: string;
  poNumber?: string | null;
  poDate?: string | null;
  client: {
    name: string;
    address?: string | null;
    npwp?: string | null;
  };
  items: UnifiedLineItem[];
  ppnRate?: number;
  salesDiscount?: number;
  downPaymentOrDeduction?: number;
  subtotal?: number;
  dppNilaiLain?: number;
  ppnAmount?: number;
  grandTotal?: number;
  terbilang?: string;
  penawaranMeta?: {
    lampiran?: string;
    hal?: string;
    syaratPenyerahan?: string;
    waktuPengiriman?: string;
    offerValidity?: string;
    pembayaran?: string;
  };
  suratJalanMeta?: {
    pengirim?: string;
    penerima?: string;
  };
  company?: Partial<CompanyBrandingAssets>;
}

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatDateIndo(dateInput?: string | Date | null): string {
  if (!dateInput) return '-';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS_ID[d.getMonth()] || '';
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

const fmtNum = (n: number) => Math.round(n || 0).toLocaleString('id-ID');

function sanitizeWinAnsi(input: unknown): string {
  return String(input ?? '')
    .replace(/×/g, 'x')
    .replace(/[–—]/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '')
    .trim();
}

function titleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getServerSupabase() {
  const admin = getAdminClient();
  if (admin) return admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function detectMimeFromBytes(bytes: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  return null;
}

function bytesToDataUri(bytes?: Uint8Array | null): string | null {
  if (!bytes || bytes.byteLength === 0) return null;
  const mime = detectMimeFromBytes(bytes);
  if (!mime) return null;
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
}

async function fetchImageBytesSafe(source?: string | null): Promise<Uint8Array | null> {
  const raw = (source || '').trim();
  if (!raw) return null;

  try {
    if (raw.startsWith('data:image/')) {
      const commaIdx = raw.indexOf(',');
      if (commaIdx === -1) return null;
      return new Uint8Array(Buffer.from(raw.slice(commaIdx + 1), 'base64'));
    }

    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(raw, { signal: controller.signal, cache: 'no-store' });
        if (!res.ok) return null;
        const ab = await res.arrayBuffer();
        return ab.byteLength > 0 ? new Uint8Array(ab) : null;
      } finally {
        clearTimeout(timer);
      }
    }

    const cleanRel = raw.replace(/^\/+/, '').split('?')[0];
    const localPath = path.join(process.cwd(), 'public', cleanRel);
    const buf = await fs.readFile(localPath);
    return buf.byteLength > 0 ? new Uint8Array(buf) : null;
  } catch {
    return null;
  }
}

async function embedImageSafe(pdf: PDFDocument, bytes?: Uint8Array | null): Promise<PDFImage | null> {
  if (!bytes || bytes.byteLength === 0) return null;
  try {
    const mime = detectMimeFromBytes(bytes);
    if (mime === 'image/png') return await pdf.embedPng(bytes);
    if (mime === 'image/jpeg') return await pdf.embedJpg(bytes);

    // Apabila format WebP/lainnya, konversi ke PNG secara dinamis bila sharp tersedia
    try {
      const sharp = (await import('sharp')).default;
      const converted = await sharp(bytes).png().toBuffer();
      return await pdf.embedPng(new Uint8Array(converted));
    } catch {
      return null;
    }
  } catch (err) {
    console.error('[PDF_EMBED_IMG_WARN] Gagal menyematkan aset gambar:', err);
    return null;
  }
}

export async function resolveCompanyBrandingAssets(
  overrides?: Partial<CompanyBrandingAssets>
): Promise<CompanyBrandingAssets> {
  const sb = getServerSupabase();
  let dbSettings: any = null;
  try {
    const { data } = await sb.from('company_settings').select('*').limit(1).maybeSingle();
    dbSettings = data;
  } catch {
    // Gunakan default
  }

  let storageKopUrl = '';
  let storageTtdUrl = '';
  let storageStampUrl = '';

  try {
    const { data: files } = await sb.storage.from('arsip-pdf').list('', { limit: 50 });
    const names = new Set((files || []).map((f) => f.name));
    if (names.has('kop_surat.jpg')) {
      storageKopUrl = sb.storage.from('arsip-pdf').getPublicUrl('kop_surat.jpg').data.publicUrl || '';
    }
    if (names.has('ttd.jpg')) {
      storageTtdUrl = sb.storage.from('arsip-pdf').getPublicUrl('ttd.jpg').data.publicUrl || '';
    }
    if (names.has('stempel.png')) {
      storageStampUrl = sb.storage.from('arsip-pdf').getPublicUrl('stempel.png').data.publicUrl || '';
    } else if (names.has('stamp.png')) {
      storageStampUrl = sb.storage.from('arsip-pdf').getPublicUrl('stamp.png').data.publicUrl || '';
    }
  } catch {
    // Abaikan bila bucket belum dapat diakses
  }

  const letterheadUrl =
    overrides?.letterheadUrl ||
    dbSettings?.letterhead_url ||
    storageKopUrl ||
    '/kop-default.png';
  const signatureUrl =
    overrides?.signatureUrl || dbSettings?.signature_url || storageTtdUrl || '';
  const stampUrl = overrides?.stampUrl || dbSettings?.stamp_url || storageStampUrl || '';

  const [letterheadBytes, logoBytes, signatureBytes, stampBytes] = await Promise.all([
    overrides?.letterheadBytes !== undefined
      ? Promise.resolve(overrides.letterheadBytes)
      : fetchImageBytesSafe(letterheadUrl),
    overrides?.logoBytes !== undefined
      ? Promise.resolve(overrides.logoBytes)
      : fetchImageBytesSafe('/logo-lontar.png'),
    overrides?.signatureBytes !== undefined
      ? Promise.resolve(overrides.signatureBytes)
      : fetchImageBytesSafe(signatureUrl),
    overrides?.stampBytes !== undefined
      ? Promise.resolve(overrides.stampBytes)
      : fetchImageBytesSafe(stampUrl),
  ]);

  return {
    companyName:
      overrides?.companyName || dbSettings?.company_name || DEFAULT_COMPANY_SETTINGS.company_name,
    address: overrides?.address || dbSettings?.address || DEFAULT_COMPANY_SETTINGS.address,
    phone: overrides?.phone || dbSettings?.phone || DEFAULT_COMPANY_SETTINGS.phone,
    email: overrides?.email || dbSettings?.email || DEFAULT_COMPANY_SETTINGS.email,
    directorName:
      overrides?.directorName ||
      dbSettings?.director_name ||
      DEFAULT_COMPANY_SETTINGS.director_name,
    bankName: overrides?.bankName || dbSettings?.bank_name || DEFAULT_COMPANY_SETTINGS.bank_name,
    bankAccountNumber:
      overrides?.bankAccountNumber ||
      dbSettings?.bank_account_number ||
      DEFAULT_COMPANY_SETTINGS.bank_account_number,
    bankAccountHolder:
      overrides?.bankAccountHolder ||
      dbSettings?.bank_account_holder ||
      DEFAULT_COMPANY_SETTINGS.bank_account_holder,
    isPkp: overrides?.isPkp ?? (dbSettings?.is_pkp !== false),
    letterheadUrl,
    signatureUrl,
    stampUrl,
    letterheadBytes,
    logoBytes,
    signatureBytes,
    stampBytes,
    letterheadDataUri: bytesToDataUri(letterheadBytes),
    logoDataUri: bytesToDataUri(logoBytes),
    signatureDataUri: bytesToDataUri(signatureBytes),
    stampDataUri: bytesToDataUri(stampBytes),
  };
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const cleaned = sanitizeWinAnsi(text);
  if (!cleaned) return [''];
  const paragraphs = cleaned.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

function drawTextAligned(
  page: PDFPage,
  text: string,
  opts: {
    x: number;
    y: number;
    width?: number;
    size: number;
    font: PDFFont;
    align?: 'left' | 'center' | 'right';
    color?: ReturnType<typeof rgb>;
  }
) {
  const safe = sanitizeWinAnsi(text);
  if (!safe) return;
  const w = opts.font.widthOfTextAtSize(safe, opts.size);
  let drawX = opts.x;
  if (opts.width !== undefined) {
    if (opts.align === 'center') drawX = opts.x + (opts.width - w) / 2;
    else if (opts.align === 'right') drawX = opts.x + opts.width - w;
  }
  page.drawText(safe, {
    x: drawX,
    y: opts.y,
    size: opts.size,
    font: opts.font,
    color: opts.color || rgb(0, 0, 0),
  });
}

function drawCellRpAmount(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  amount: number | null,
  font: PDFFont,
  size: number,
  padX = 6
) {
  page.drawText('Rp', { x: x + padX, y, size, font, color: rgb(0, 0, 0) });
  const valStr = amount && amount > 0 ? fmtNum(amount) : '-';
  drawTextAligned(page, valStr, {
    x: x + padX,
    y,
    width: width - padX * 2,
    size,
    font,
    align: 'right',
  });
}

function drawSignatureImages(
  page: PDFPage,
  centerX: number,
  boxBottomY: number,
  boxHeight: number,
  sigImg: PDFImage | null,
  stampImg: PDFImage | null
) {
  if (stampImg) {
    const scale = Math.min(82 / stampImg.width, (boxHeight + 8) / stampImg.height);
    const sw = stampImg.width * scale;
    const sh = stampImg.height * scale;
    page.drawImage(stampImg, {
      x: centerX - sw * 0.85,
      y: boxBottomY + (boxHeight - sh) / 2,
      width: sw,
      height: sh,
      opacity: 0.82,
    });
  }
  if (sigImg) {
    const scale = Math.min(115 / sigImg.width, boxHeight / sigImg.height);
    const w = sigImg.width * scale;
    const h = sigImg.height * scale;
    page.drawImage(sigImg, {
      x: centerX - w / 2,
      y: boxBottomY + (boxHeight - h) / 2,
      width: w,
      height: h,
    });
  }
}

/**
 * 1. INVOICE A4 PORTRAIT (210 x 297 mm) - Identik dengan InvoiceA4Template.tsx
 */
async function renderInvoicePdf(
  pdf: PDFDocument,
  payload: UnifiedDocumentPayload,
  branding: CompanyBrandingAssets
) {
  const page = pdf.addPage([595.28, 841.89]);
  const fReg = await pdf.embedFont(StandardFonts.Helvetica);
  const fBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fItalic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const fBoldItalic = await pdf.embedFont(StandardFonts.HelveticaBoldOblique);

  const [kopImg, sigImg, stampImg] = await Promise.all([
    embedImageSafe(pdf, branding.letterheadBytes),
    embedImageSafe(pdf, branding.signatureBytes),
    embedImageSafe(pdf, branding.stampBytes),
  ]);

  const marginX = 56.69; // 20mm
  const contentW = 595.28 - marginX * 2; // 481.9pt
  let y = 841.89 - 42.52; // 15mm top

  // Kop Surat terpusat + garis bawah tebal hitam (border-b-2 border-black)
  if (kopImg) {
    const maxW = contentW;
    const maxH = 68;
    const scale = Math.min(maxW / kopImg.width, maxH / kopImg.height);
    const drawW = kopImg.width * scale;
    const drawH = kopImg.height * scale;
    page.drawImage(kopImg, {
      x: marginX + (contentW - drawW) / 2,
      y: y - drawH,
      width: drawW,
      height: drawH,
    });
    y -= drawH + 10;
  } else {
    drawTextAligned(page, branding.companyName.toUpperCase(), {
      x: marginX,
      y: y - 16,
      width: contentW,
      size: 16,
      font: fBold,
      align: 'center',
      color: rgb(0, 0.169, 0.357),
    });
    drawTextAligned(page, branding.address, {
      x: marginX,
      y: y - 30,
      width: contentW,
      size: 9.5,
      font: fReg,
      align: 'center',
    });
    drawTextAligned(page, `Telp. ${branding.phone}  |  E-mail: ${branding.email}`, {
      x: marginX,
      y: y - 42,
      width: contentW,
      size: 9,
      font: fReg,
      align: 'center',
    });
    y -= 52;
  }

  page.drawLine({
    start: { x: marginX, y },
    end: { x: marginX + contentW, y },
    thickness: 1.8,
    color: rgb(0, 0, 0),
  });
  y -= 24;

  // Judul FAKTUR PENJUALAN (bold, uppercase, underline)
  const title = 'FAKTUR PENJUALAN';
  const titleSize = 14;
  const titleW = fBold.widthOfTextAtSize(title, titleSize);
  const titleX = marginX + (contentW - titleW) / 2;
  page.drawText(title, { x: titleX, y, size: titleSize, font: fBold });
  page.drawLine({
    start: { x: titleX, y: y - 2 },
    end: { x: titleX + titleW, y: y - 2 },
    thickness: 1,
    color: rgb(0, 0, 0),
  });
  y -= 24;

  // Baris Nomor Invoice & Tanggal
  page.drawText('Invoice', { x: marginX, y, size: 10, font: fBold });
  page.drawText(`: ${sanitizeWinAnsi(payload.docNumber || '-')}`, {
    x: marginX + 48,
    y,
    size: 10,
    font: fReg,
  });
  drawTextAligned(page, `Tanggal: ${formatDateIndo(payload.docDate)}`, {
    x: marginX,
    y,
    width: contentW,
    size: 10,
    font: fReg,
    align: 'right',
  });
  y -= 14;

  // Kotak Kepada Yth (kiri) & Info PO (kanan)
  const clientBoxW = 225;
  const addrLines = wrapText(payload.client.address || '-', fReg, 9.5, clientBoxW - 16);
  const hasNpwp = Boolean(payload.client.npwp && payload.client.npwp.trim());
  const clientLinesCount = 2 + addrLines.length + (hasNpwp ? 1 : 0);
  const clientBoxH = Math.max(58, clientLinesCount * 13 + 14);

  page.drawRectangle({
    x: marginX,
    y: y - clientBoxH,
    width: clientBoxW,
    height: clientBoxH,
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.9,
  });

  let cy = y - 14;
  page.drawText('Kepada Yth.', { x: marginX + 8, y: cy, size: 9.5, font: fBold });
  cy -= 13;
  const nameLines = wrapText(payload.client.name || 'NAMA KLIEN', fBold, 9.5, clientBoxW - 16);
  for (const nl of nameLines.slice(0, 2)) {
    page.drawText(nl, { x: marginX + 8, y: cy, size: 9.5, font: fBold });
    cy -= 12.5;
  }
  for (const al of addrLines.slice(0, 3)) {
    page.drawText(al, { x: marginX + 8, y: cy, size: 9, font: fReg });
    cy -= 12;
  }
  if (hasNpwp) {
    page.drawText(`NPWP: ${sanitizeWinAnsi(payload.client.npwp)}`, {
      x: marginX + 8,
      y: cy,
      size: 9,
      font: fReg,
    });
  }

  if (payload.poNumber || payload.poDate) {
    let py = y - 12;
    if (payload.poNumber) {
      drawTextAligned(page, `No. Purchase Order : ${sanitizeWinAnsi(payload.poNumber)}`, {
        x: marginX + clientBoxW + 10,
        y: py,
        width: contentW - clientBoxW - 10,
        size: 9.5,
        font: fBold,
        align: 'right',
      });
      py -= 14;
    }
    if (payload.poDate) {
      drawTextAligned(page, `Tanggal PO : ${formatDateIndo(payload.poDate)}`, {
        x: marginX + clientBoxW + 10,
        y: py,
        width: contentW - clientBoxW - 10,
        size: 9.5,
        font: fBold,
        align: 'right',
      });
    }
  }

  y -= clientBoxH + 18;

  // Perhitungan pajak identik dengan InvoiceA4Template
  const ppnRate = payload.ppnRate ?? (branding.isPkp ? 11 : 0);
  const calc = calculateInvoice({
    items: payload.items.map((it) => ({
      description: it.description,
      qty: it.qty,
      unitPrice: it.unitPrice,
      itemDiscount: it.itemDiscount || 0,
      isLuxuryGoods: it.isLuxuryGoods || ppnRate === 12,
    })),
    isPkp: ppnRate > 0,
    ppnMode: (ppnRate === 12 ? 12 : ppnRate === 0 ? 0 : 11) as 0 | 11 | 12,
    salesDiscount: payload.salesDiscount || 0,
    downPaymentOrDeduction: payload.downPaymentOrDeduction || 0,
  });

  const subtotal = payload.subtotal ?? calc.subtotal;
  const salesDiscount = payload.salesDiscount ?? calc.salesDiscount;
  const dppNilaiLain = payload.dppNilaiLain ?? calc.dppNilaiLain;
  const ppnAmount = payload.ppnAmount ?? calc.ppnAmount;
  const downPayment = payload.downPaymentOrDeduction ?? calc.downPaymentOrDeduction;
  const grandTotal = payload.grandTotal ?? calc.grandTotal;
  const terbilang = payload.terbilang || calc.terbilang || terbilangRupiah(grandTotal);

  // Kolom tabel: NO. (28) | QTY (48) | URAIAN (217.9) | HARGA SATUAN (94) | TOTAL HARGA (94)
  const colW = [28, 48, contentW - 28 - 48 - 94 - 94, 94, 94];
  const colX = [
    marginX,
    marginX + colW[0],
    marginX + colW[0] + colW[1],
    marginX + colW[0] + colW[1] + colW[2],
    marginX + colW[0] + colW[1] + colW[2] + colW[3],
  ];

  const headerBg = rgb(0.722, 0.82, 0.878); // #b8d1e0
  const h1 = 18;
  const h2 = 13;

  // Header baris 1
  page.drawRectangle({
    x: marginX,
    y: y - h1,
    width: contentW,
    height: h1,
    color: headerBg,
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.9,
  });
  const headers = ['NO.', 'QTY', 'URAIAN', 'HARGA SATUAN', 'TOTAL HARGA'];
  headers.forEach((label, idx) => {
    drawTextAligned(page, label, {
      x: colX[idx],
      y: y - 12.5,
      width: colW[idx],
      size: 8.5,
      font: fBold,
      align: 'center',
    });
    if (idx > 0) {
      page.drawLine({
        start: { x: colX[idx], y },
        end: { x: colX[idx], y: y - h1 },
        thickness: 0.9,
      });
    }
  });
  y -= h1;

  // Header baris 2 (1 | 2 | 3 | 4 | 5)
  page.drawRectangle({
    x: marginX,
    y: y - h2,
    width: contentW,
    height: h2,
    color: headerBg,
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.9,
  });
  ['1', '2', '3', '4', '5'].forEach((num, idx) => {
    drawTextAligned(page, num, {
      x: colX[idx],
      y: y - 9.5,
      width: colW[idx],
      size: 7.5,
      font: fReg,
      align: 'center',
    });
    if (idx > 0) {
      page.drawLine({
        start: { x: colX[idx], y },
        end: { x: colX[idx], y: y - h2 },
        thickness: 0.9,
      });
    }
  });
  y -= h2;

  // Body rows (border-x saja seperti InvoiceA4Template.tsx)
  const bodyStartTop = y;
  for (let i = 0; i < payload.items.length; i++) {
    const it = payload.items[i];
    const descLines = wrapText(it.description, fReg, 9, colW[2] - 10);
    const rowH = Math.max(17, descLines.length * 11.5 + 6);
    const itemTotal = Math.max(0, it.qty * it.unitPrice - (it.itemDiscount || 0));

    drawTextAligned(page, String(i + 1), {
      x: colX[0],
      y: y - 12,
      width: colW[0],
      size: 9,
      font: fReg,
      align: 'center',
    });
    drawTextAligned(page, `${it.qty} ${it.unit || 'Pcs'}`, {
      x: colX[1],
      y: y - 12,
      width: colW[1],
      size: 9,
      font: fReg,
      align: 'center',
    });
    descLines.forEach((dl, lIdx) => {
      page.drawText(dl, {
        x: colX[2] + 5,
        y: y - 12 - lIdx * 11.5,
        size: 9,
        font: fReg,
      });
    });
    drawCellRpAmount(page, colX[3], y - 12, colW[3], it.unitPrice, fReg, 9);
    drawCellRpAmount(page, colX[4], y - 12, colW[4], itemTotal, fReg, 9);

    y -= rowH;
  }

  // 2 baris kosong spacer seperti template web
  y -= 28;

  // Gambar garis vertikal kolom untuk seluruh body
  for (let c = 0; c <= 5; c++) {
    const lx = c < 5 ? colX[c] : marginX + contentW;
    page.drawLine({
      start: { x: lx, y: bodyStartTop },
      end: { x: lx, y },
      thickness: 0.9,
    });
  }
  page.drawLine({
    start: { x: marginX, y },
    end: { x: marginX + contentW, y },
    thickness: 0.9,
  });

  // Footer Summary + Terbilang
  const showDppNilaiLain = ppnRate === 11 && subtotal - salesDiscount > 0;
  const summaryRows: { label: string; value: number; bold?: boolean; small?: boolean }[] = [
    { label: 'Sub Total', value: subtotal },
  ];
  if (salesDiscount > 0) {
    summaryRows.push({ label: 'Diskon Penjualan', value: salesDiscount });
  }
  if (showDppNilaiLain) {
    summaryRows.push({ label: 'DPP Nilai Lain (11/12)', value: dppNilaiLain, small: true });
  }
  summaryRows.push({
    label: ppnRate === 11 ? 'PPN 12% (Efektif 11%)' : `PPN ${ppnRate}%`,
    value: ppnAmount,
  });
  summaryRows.push({ label: 'Uang Muka / Potongan', value: downPayment });
  summaryRows.push({ label: 'Total', value: grandTotal, bold: true });

  const sumRowH = 16;
  const totalSummaryH = summaryRows.length * sumRowH;
  const leftSpanW = colW[0] + colW[1] + colW[2];

  // Kotak kiri TERBILANG (merged sepanjang summaryRows)
  page.drawRectangle({
    x: marginX,
    y: y - totalSummaryH,
    width: leftSpanW,
    height: totalSummaryH,
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.9,
  });
  page.drawText('TERBILANG :', {
    x: marginX + 6,
    y: y - 13,
    size: 9,
    font: fItalic,
  });
  const terbLines = wrapText(titleCase(terbilang), fItalic, 9, leftSpanW - 12);
  terbLines.slice(0, 4).forEach((tl, idx) => {
    page.drawText(tl, {
      x: marginX + 6,
      y: y - 26 - idx * 12,
      size: 9,
      font: fItalic,
    });
  });

  // Baris ringkasan kanan
  summaryRows.forEach((sr, idx) => {
    const ry = y - idx * sumRowH;
    page.drawRectangle({
      x: colX[3],
      y: ry - sumRowH,
      width: colW[3],
      height: sumRowH,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.9,
    });
    page.drawRectangle({
      x: colX[4],
      y: ry - sumRowH,
      width: colW[4],
      height: sumRowH,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.9,
    });
    page.drawText(sr.label, {
      x: colX[3] + 5,
      y: ry - 11.5,
      size: sr.small ? 7.6 : 8.8,
      font: sr.bold ? fBoldItalic : fItalic,
    });
    drawCellRpAmount(
      page,
      colX[4],
      ry - 11.5,
      colW[4],
      sr.value,
      sr.bold ? fBold : fReg,
      8.8
    );
  });

  y -= totalSummaryH;

  // Baris pemisah tipis h-2
  const gapH = 6;
  page.drawRectangle({
    x: marginX,
    y: y - gapH,
    width: contentW,
    height: gapH,
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.9,
  });
  y -= gapH;

  // Kotak Rekening Bank Pembayaran
  const bankBoxH = 48;
  page.drawRectangle({
    x: marginX,
    y: y - bankBoxH,
    width: contentW,
    height: bankBoxH,
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.9,
  });
  page.drawText('Pembayaran ditransfer ke Rekening :', {
    x: marginX + 8,
    y: y - 13,
    size: 9,
    font: fReg,
  });
  const bankLabel = sanitizeWinAnsi(branding.bankName || 'BCA');
  page.drawText(bankLabel, {
    x: marginX + 8,
    y: y - 27,
    size: 9.5,
    font: fBoldItalic,
  });
  const bankLabelW = fBoldItalic.widthOfTextAtSize(bankLabel, 9.5);
  page.drawLine({
    start: { x: marginX + 8, y: y - 28.5 },
    end: { x: marginX + 8 + bankLabelW, y: y - 28.5 },
    thickness: 0.8,
  });
  page.drawText('Atas Nama', { x: marginX + 56, y: y - 27, size: 9, font: fReg });
  page.drawText(
    `: ${sanitizeWinAnsi(branding.bankAccountHolder || branding.companyName.toUpperCase())}`,
    { x: marginX + 124, y: y - 27, size: 9, font: fReg }
  );
  page.drawText('No Rekening', { x: marginX + 56, y: y - 40, size: 9, font: fReg });
  page.drawText(`: ${sanitizeWinAnsi(branding.bankAccountNumber || '-')}`, {
    x: marginX + 124,
    y: y - 40,
    size: 9,
    font: fReg,
  });

  y -= bankBoxH + 26;

  // Blok Tanda Tangan Direktur (kiri bawah sesuai InvoiceA4Template.tsx)
  const sigCenterX = marginX + 78;
  drawTextAligned(page, 'Hormat Kami,', {
    x: sigCenterX - 60,
    y,
    width: 120,
    size: 9.5,
    font: fReg,
    align: 'center',
  });

  const sigAreaBottom = y - 54;
  drawSignatureImages(page, sigCenterX, sigAreaBottom, 46, sigImg, stampImg);

  const dirText = `( ${sanitizeWinAnsi(branding.directorName || 'M. SOLEH')} )`;
  const dirW = Math.max(96, fBold.widthOfTextAtSize(dirText, 9.5) + 16);
  drawTextAligned(page, dirText, {
    x: sigCenterX - dirW / 2,
    y: sigAreaBottom - 10,
    width: dirW,
    size: 9.5,
    font: fBold,
    align: 'center',
  });
  page.drawLine({
    start: { x: sigCenterX - dirW / 2, y: sigAreaBottom - 13 },
    end: { x: sigCenterX + dirW / 2, y: sigAreaBottom - 13 },
    thickness: 0.9,
  });
  drawTextAligned(page, 'Direktur', {
    x: sigCenterX - 60,
    y: sigAreaBottom - 25,
    width: 120,
    size: 9,
    font: fItalic,
    align: 'center',
  });
}

/**
 * 2. SURAT JALAN CONTINUOUS FORM LANDSCAPE (240 x 140 mm) - Identik dengan SuratJalanA4Template.tsx
 */
async function renderSuratJalanPdf(
  pdf: PDFDocument,
  payload: UnifiedDocumentPayload,
  branding: CompanyBrandingAssets
) {
  // 240mm x 140mm = 680.31 x 396.85 pt
  const pageW = 680.31;
  const extraItems = Math.max(0, payload.items.length - 4);
  const pageH = 396.85 + extraItems * 18;
  const page = pdf.addPage([pageW, pageH]);

  const fReg = await pdf.embedFont(StandardFonts.Helvetica);
  const fBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const [logoImg, sigImg, stampImg] = await Promise.all([
    embedImageSafe(pdf, branding.logoBytes),
    embedImageSafe(pdf, branding.signatureBytes),
    embedImageSafe(pdf, branding.stampBytes),
  ]);

  const marginX = 34.02; // 12mm
  const contentW = pageW - marginX * 2; // 612.27pt
  let y = pageH - 22.68; // 8mm top

  const leftW = contentW * 0.55;
  const rightX = marginX + leftW + 18;

  // Kolom Kiri Atas: Logo + Identitas Perusahaan (#002B5B)
  let textOffsetX = marginX;
  if (logoImg) {
    const scale = Math.min(50 / logoImg.width, 48 / logoImg.height);
    const lw = logoImg.width * scale;
    const lh = logoImg.height * scale;
    page.drawImage(logoImg, { x: marginX, y: y - lh, width: lw, height: lh });
    textOffsetX = marginX + lw + 8;
  }

  page.drawText(sanitizeWinAnsi(branding.companyName.toUpperCase()), {
    x: textOffsetX,
    y: y - 13,
    size: 13.5,
    font: fBold,
    color: rgb(0, 0.169, 0.357),
  });
  page.drawText(sanitizeWinAnsi(branding.address), {
    x: textOffsetX,
    y: y - 25,
    size: 8.2,
    font: fReg,
  });
  page.drawText(`Telp. ${sanitizeWinAnsi(branding.phone)}`, {
    x: textOffsetX,
    y: y - 35,
    size: 8.2,
    font: fReg,
  });
  page.drawText(`E-mail: ${sanitizeWinAnsi(branding.email)}`, {
    x: textOffsetX,
    y: y - 45,
    size: 8.2,
    font: fReg,
  });

  // Kepada Yth di bawah identitas
  let leftY = y - 64;
  page.drawText('Kepada Yth.', { x: marginX, y: leftY, size: 9, font: fBold });
  leftY -= 12;
  page.drawText(sanitizeWinAnsi(payload.client.name || 'NAMA KLIEN'), {
    x: marginX,
    y: leftY,
    size: 10,
    font: fBold,
  });
  leftY -= 11.5;
  const sjAddr = wrapText(payload.client.address || '-', fReg, 8.8, leftW - 20);
  for (const al of sjAddr.slice(0, 2)) {
    page.drawText(al, { x: marginX, y: leftY, size: 8.8, font: fReg });
    leftY -= 11;
  }
  if (payload.client.npwp) {
    page.drawText(`NPWP: ${sanitizeWinAnsi(payload.client.npwp)}`, {
      x: marginX,
      y: leftY,
      size: 8.5,
      font: fReg,
    });
    leftY -= 11;
  }

  // Kolom Kanan Atas: SURAT JALAN + Purchase Order
  let rightY = y - 14;
  const sjTitle = 'SURAT JALAN';
  const sjTitleW = fBold.widthOfTextAtSize(sjTitle, 15);
  page.drawText(sjTitle, { x: rightX, y: rightY, size: 15, font: fBold });
  page.drawLine({
    start: { x: rightX, y: rightY - 2 },
    end: { x: rightX + sjTitleW, y: rightY - 2 },
    thickness: 1,
  });
  rightY -= 18;
  page.drawText('No', { x: rightX, y: rightY, size: 9, font: fBold });
  page.drawText(`: ${sanitizeWinAnsi(payload.docNumber || '-')}`, {
    x: rightX + 42,
    y: rightY,
    size: 9,
    font: fBold,
  });
  rightY -= 12;
  page.drawText('Tanggal', { x: rightX, y: rightY, size: 9, font: fBold });
  page.drawText(`: ${formatDateIndo(payload.docDate)}`, {
    x: rightX + 42,
    y: rightY,
    size: 9,
    font: fBold,
  });
  rightY -= 18;
  page.drawText('Purchase Order', { x: rightX, y: rightY, size: 10.5, font: fBold });
  rightY -= 13;
  page.drawText('No', { x: rightX, y: rightY, size: 9, font: fBold });
  page.drawText(`: ${sanitizeWinAnsi(payload.poNumber || '-')}`, {
    x: rightX + 42,
    y: rightY,
    size: 9,
    font: fBold,
  });
  rightY -= 12;
  page.drawText('Tanggal', { x: rightX, y: rightY, size: 9, font: fBold });
  page.drawText(`: ${payload.poDate ? formatDateIndo(payload.poDate) : '-'}`, {
    x: rightX + 42,
    y: rightY,
    size: 9,
    font: fBold,
  });

  y = Math.min(leftY, rightY) - 10;
  page.drawText('Bersama ini kami kirimkan sejumlah barang berikut ini :', {
    x: marginX,
    y,
    size: 9,
    font: fReg,
  });
  y -= 10;

  // Tabel: NO (28) | QTY (48) | SATUAN (62) | NAMA BARANG (flex) | KETERANGAN (135)
  const colW = [28, 48, 62, contentW - 28 - 48 - 62 - 135, 135];
  const colX = [
    marginX,
    marginX + colW[0],
    marginX + colW[0] + colW[1],
    marginX + colW[0] + colW[1] + colW[2],
    marginX + colW[0] + colW[1] + colW[2] + colW[3],
  ];

  const thH = 18;
  page.drawRectangle({
    x: marginX,
    y: y - thH,
    width: contentW,
    height: thH,
    color: rgb(0.953, 0.957, 0.965),
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.9,
  });
  const sjHeaders = ['NO', 'QTY', 'SATUAN', 'NAMA BARANG', 'KETERANGAN'];
  sjHeaders.forEach((h, idx) => {
    drawTextAligned(page, h, {
      x: idx >= 3 ? colX[idx] + 6 : colX[idx],
      y: y - 12.5,
      width: idx >= 3 ? colW[idx] - 12 : colW[idx],
      size: 8.5,
      font: fBold,
      align: idx >= 3 ? 'left' : 'center',
    });
    if (idx > 0) {
      page.drawLine({
        start: { x: colX[idx], y },
        end: { x: colX[idx], y: y - thH },
        thickness: 0.9,
      });
    }
  });
  y -= thH;

  const rows = [
    ...payload.items.map((it, idx) => ({
      no: String(idx + 1),
      qty: String(it.qty),
      unit: it.unit || 'Pcs',
      name: it.description,
      notes: it.notes || '-',
    })),
    { no: '', qty: '', unit: '', name: '', notes: '' },
    { no: '', qty: '', unit: '', name: '', notes: '' },
  ];

  for (const r of rows) {
    const nameLines = r.name ? wrapText(r.name, fReg, 8.8, colW[3] - 12) : [''];
    const rowH = Math.max(16, nameLines.length * 11 + 5);
    page.drawRectangle({
      x: marginX,
      y: y - rowH,
      width: contentW,
      height: rowH,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.8,
    });
    for (let idx = 1; idx < 5; idx++) {
      page.drawLine({
        start: { x: colX[idx], y },
        end: { x: colX[idx], y: y - rowH },
        thickness: 0.8,
      });
    }
    if (r.no) {
      drawTextAligned(page, r.no, {
        x: colX[0],
        y: y - 11.5,
        width: colW[0],
        size: 8.8,
        font: fReg,
        align: 'center',
      });
      drawTextAligned(page, r.qty, {
        x: colX[1],
        y: y - 11.5,
        width: colW[1],
        size: 8.8,
        font: fReg,
        align: 'center',
      });
      drawTextAligned(page, r.unit, {
        x: colX[2],
        y: y - 11.5,
        width: colW[2],
        size: 8.8,
        font: fReg,
        align: 'center',
      });
      nameLines.forEach((nl, lIdx) => {
        page.drawText(nl, {
          x: colX[3] + 6,
          y: y - 11.5 - lIdx * 11,
          size: 8.8,
          font: fReg,
        });
      });
      page.drawText(sanitizeWinAnsi(r.notes), {
        x: colX[4] + 6,
        y: y - 11.5,
        size: 8.8,
        font: fReg,
      });
    }
    y -= rowH;
  }

  y -= 18;

  // Footer 3 Kolom Tanda Tangan: Penerima / Toko | Sopir / Pengirim | Hormat Kami
  const colThird = contentW / 3;
  const c1 = marginX + colThird * 0.5;
  const c2 = marginX + colThird * 1.5;
  const c3 = marginX + colThird * 2.5;

  drawTextAligned(page, 'Penerima / Toko,', {
    x: c1 - 65,
    y,
    width: 130,
    size: 9,
    font: fReg,
    align: 'center',
  });
  drawTextAligned(page, 'Sopir / Pengirim,', {
    x: c2 - 65,
    y,
    width: 130,
    size: 9,
    font: fReg,
    align: 'center',
  });
  drawTextAligned(page, 'Hormat Kami,', {
    x: c3 - 65,
    y,
    width: 130,
    size: 9,
    font: fReg,
    align: 'center',
  });

  const sigBottom = y - 44;
  drawSignatureImages(page, c3, sigBottom, 38, sigImg, stampImg);

  const penerimaText = sanitizeWinAnsi(payload.suratJalanMeta?.penerima || '');
  if (penerimaText) {
    drawTextAligned(page, penerimaText, {
      x: c1 - 60,
      y: sigBottom - 6,
      width: 120,
      size: 9,
      font: fBold,
      align: 'center',
    });
  }
  page.drawLine({ start: { x: c1 - 52, y: sigBottom - 8 }, end: { x: c1 + 52, y: sigBottom - 8 }, thickness: 0.9 });
  page.drawLine({ start: { x: c2 - 52, y: sigBottom - 8 }, end: { x: c2 + 52, y: sigBottom - 8 }, thickness: 0.9 });

  const pengirimName = sanitizeWinAnsi(
    branding.directorName || payload.suratJalanMeta?.pengirim || 'M. SOLEH'
  );
  const pW = Math.max(80, fBold.widthOfTextAtSize(pengirimName, 9) + 8);
  drawTextAligned(page, pengirimName, {
    x: c3 - pW / 2,
    y: sigBottom - 6,
    width: pW,
    size: 9,
    font: fBold,
    align: 'center',
  });
  page.drawLine({
    start: { x: c3 - pW / 2, y: sigBottom - 8 },
    end: { x: c3 + pW / 2, y: sigBottom - 8 },
    thickness: 0.9,
  });
}

/**
 * 3. SURAT PENAWARAN A4 PORTRAIT (210 x 297 mm) - Identik dengan SuratPenawaranA4Template.tsx
 */
async function renderPenawaranPdf(
  pdf: PDFDocument,
  payload: UnifiedDocumentPayload,
  branding: CompanyBrandingAssets
) {
  const page = pdf.addPage([595.28, 841.89]);
  const fReg = await pdf.embedFont(StandardFonts.Helvetica);
  const fBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fBoldItalic = await pdf.embedFont(StandardFonts.HelveticaBoldOblique);

  const [logoImg, sigImg, stampImg] = await Promise.all([
    embedImageSafe(pdf, branding.logoBytes),
    embedImageSafe(pdf, branding.signatureBytes),
    embedImageSafe(pdf, branding.stampBytes),
  ]);

  const marginX = 42.52; // 15mm
  const contentW = 595.28 - marginX * 2; // 510.24pt
  let y = 841.89 - 34.02; // 12mm top

  // Header Logo + Identitas Perusahaan (#002B5B) + border-b-2 border-black
  let hx = marginX;
  if (logoImg) {
    const scale = Math.min(58 / logoImg.width, 55 / logoImg.height);
    const lw = logoImg.width * scale;
    const lh = logoImg.height * scale;
    page.drawImage(logoImg, { x: marginX, y: y - lh, width: lw, height: lh });
    hx = marginX + lw + 10;
  }
  page.drawText(sanitizeWinAnsi(branding.companyName.toUpperCase()), {
    x: hx,
    y: y - 15,
    size: 15,
    font: fBold,
    color: rgb(0, 0.169, 0.357),
  });
  page.drawText(sanitizeWinAnsi(branding.address), { x: hx, y: y - 28, size: 9, font: fBold });
  page.drawText(`Telp. ${sanitizeWinAnsi(branding.phone)}`, { x: hx, y: y - 40, size: 9, font: fBold });
  page.drawText(`E-mail : ${sanitizeWinAnsi(branding.email)}`, { x: hx, y: y - 52, size: 9, font: fBold });

  y -= 62;
  page.drawLine({
    start: { x: marginX, y },
    end: { x: marginX + contentW, y },
    thickness: 1.8,
  });
  y -= 20;

  // Judul SURAT PENAWARAN + No & Tanggal
  const spTitle = 'SURAT PENAWARAN';
  const spW = fBold.widthOfTextAtSize(spTitle, 13);
  const spX = marginX + (contentW - spW) / 2;
  page.drawText(spTitle, { x: spX, y, size: 13, font: fBold });
  page.drawLine({ start: { x: spX, y: y - 2 }, end: { x: spX + spW, y: y - 2 }, thickness: 1 });
  y -= 20;

  page.drawText(`No : ${sanitizeWinAnsi(payload.docNumber || '-')}`, {
    x: marginX,
    y,
    size: 9.5,
    font: fBold,
  });
  drawTextAligned(page, `Surabaya, ${formatDateIndo(payload.docDate)}`, {
    x: marginX,
    y,
    width: contentW,
    size: 9.5,
    font: fBold,
    align: 'right',
  });
  y -= 22;

  // Kepada Yth (kiri) & Lampiran/Hal (kanan)
  page.drawText('Kepada Yth.', { x: marginX, y, size: 9.5, font: fReg });
  const rightMetaX = marginX + contentW * 0.62;
  page.drawText('Lampiran', { x: rightMetaX, y, size: 9.5, font: fBoldItalic });
  page.drawText(`: ${sanitizeWinAnsi(payload.penawaranMeta?.lampiran || '-')}`, {
    x: rightMetaX + 54,
    y,
    size: 9.5,
    font: fReg,
  });
  y -= 13;

  page.drawText(sanitizeWinAnsi(payload.client.name || 'NAMA KLIEN'), {
    x: marginX,
    y,
    size: 9.5,
    font: fBold,
  });
  page.drawText('Hal', { x: rightMetaX, y, size: 9.5, font: fBold });
  page.drawText(`: ${sanitizeWinAnsi(payload.penawaranMeta?.hal || 'Penawaran Harga')}`, {
    x: rightMetaX + 54,
    y,
    size: 9.5,
    font: fReg,
  });
  y -= 13;

  const addrLines = wrapText(payload.client.address || '-', fReg, 9, contentW * 0.55);
  for (const al of addrLines.slice(0, 3)) {
    page.drawText(al, { x: marginX, y, size: 9, font: fReg });
    y -= 12;
  }
  y -= 8;

  page.drawText('Dengan ini kami memberikan penawaran harga atas barang sebagai berikut :', {
    x: marginX,
    y,
    size: 9.5,
    font: fReg,
  });
  y -= 10;

  // Perhitungan
  const ppnRate = payload.ppnRate ?? (branding.isPkp ? 11 : 0);
  const calc = calculateInvoice({
    items: payload.items.map((it) => ({
      description: it.description,
      qty: it.qty,
      unitPrice: it.unitPrice,
      itemDiscount: it.itemDiscount || 0,
      isLuxuryGoods: it.isLuxuryGoods || ppnRate === 12,
    })),
    isPkp: ppnRate > 0,
    ppnMode: (ppnRate === 12 ? 12 : ppnRate === 0 ? 0 : 11) as 0 | 11 | 12,
  });

  const dppKomersial = payload.subtotal ?? calc.dppKomersial;
  const ppnAmount = payload.ppnAmount ?? calc.ppnAmount;
  const grandTotal = payload.grandTotal ?? calc.grandTotal;

  // Kolom tabel: NO (26) | QTY (54) | URAIAN (flex) | HARGA SATUAN (92) | TOTAL HARGA (100)
  const colW = [26, 54, contentW - 26 - 54 - 92 - 100, 92, 100];
  const colX = [
    marginX,
    marginX + colW[0],
    marginX + colW[0] + colW[1],
    marginX + colW[0] + colW[1] + colW[2],
    marginX + colW[0] + colW[1] + colW[2] + colW[3],
  ];

  const tableTopY = y;
  const thH = 18;
  page.drawRectangle({
    x: marginX,
    y: y - thH,
    width: contentW,
    height: thH,
    color: rgb(0.953, 0.957, 0.965),
    borderColor: rgb(0, 0, 0),
    borderWidth: 1,
  });
  ['NO', 'QTY', 'URAIAN', 'HARGA SATUAN', 'TOTAL HARGA'].forEach((h, idx) => {
    drawTextAligned(page, h, {
      x: colX[idx],
      y: y - 12.5,
      width: colW[idx],
      size: 8.5,
      font: fBold,
      align: 'center',
    });
    if (idx > 0) {
      page.drawLine({ start: { x: colX[idx], y }, end: { x: colX[idx], y: y - thH }, thickness: 0.9 });
    }
  });
  y -= thH;

  for (let i = 0; i < payload.items.length; i++) {
    const it = payload.items[i];
    const descLines = wrapText(it.description, fReg, 9, colW[2] - 10);
    const rowH = Math.max(17, descLines.length * 11.5 + 6);
    const lineTotal = Math.max(0, it.qty * it.unitPrice - (it.itemDiscount || 0));

    page.drawRectangle({
      x: marginX,
      y: y - rowH,
      width: contentW,
      height: rowH,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.8,
    });
    for (let c = 1; c < 5; c++) {
      page.drawLine({ start: { x: colX[c], y }, end: { x: colX[c], y: y - rowH }, thickness: 0.8 });
    }
    drawTextAligned(page, String(i + 1), {
      x: colX[0],
      y: y - 12,
      width: colW[0],
      size: 9,
      font: fReg,
      align: 'center',
    });
    drawTextAligned(page, `${it.qty} ${it.unit || 'Pcs'}`, {
      x: colX[1],
      y: y - 12,
      width: colW[1],
      size: 9,
      font: fReg,
      align: 'center',
    });
    descLines.forEach((dl, lIdx) => {
      page.drawText(dl, { x: colX[2] + 5, y: y - 12 - lIdx * 11.5, size: 9, font: fReg });
    });
    drawCellRpAmount(page, colX[3], y - 12, colW[3], it.unitPrice, fReg, 9);
    drawCellRpAmount(page, colX[4], y - 12, colW[4], lineTotal, fReg, 9);
    y -= rowH;
  }

  // Ruang kosong h-24 sebelum subtotal seperti SuratPenawaranA4Template.tsx
  const spacerH = 44;
  page.drawRectangle({
    x: marginX,
    y: y - spacerH,
    width: contentW,
    height: spacerH,
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.8,
  });
  for (let c = 1; c < 5; c++) {
    page.drawLine({ start: { x: colX[c], y }, end: { x: colX[c], y: y - spacerH }, thickness: 0.8 });
  }
  y -= spacerH;

  const spanLeftW = colW[0] + colW[1] + colW[2] + colW[3];
  const spSummary: { label: string; val: number; bold?: boolean }[] = [
    { label: 'Sub Total (DPP)', val: dppKomersial },
  ];
  if (ppnRate > 0) {
    spSummary.push({
      label: ppnRate === 11 ? 'PPN 12% x DPP Nilai Lain (Efektif 11%)' : `PPN ${ppnRate}%`,
      val: ppnAmount,
    });
  }
  spSummary.push({ label: 'Grand Total Penawaran', val: grandTotal, bold: true });

  for (const sr of spSummary) {
    const rh = 17;
    page.drawRectangle({
      x: marginX,
      y: y - rh,
      width: spanLeftW,
      height: rh,
      color: sr.bold ? rgb(0.953, 0.957, 0.965) : rgb(0.976, 0.98, 0.984),
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.9,
    });
    page.drawRectangle({
      x: colX[4],
      y: y - rh,
      width: colW[4],
      height: rh,
      color: sr.bold ? rgb(0.953, 0.957, 0.965) : rgb(0.976, 0.98, 0.984),
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.9,
    });
    drawTextAligned(page, sr.label, {
      x: marginX,
      y: y - 12,
      width: spanLeftW - 8,
      size: 9,
      font: sr.bold ? fBold : fBoldItalic,
      align: 'right',
    });
    drawCellRpAmount(page, colX[4], y - 12, colW[4], sr.val, fBold, 9);
    y -= rh;
  }

  // Bingkai tebal tabel utama
  page.drawRectangle({
    x: marginX,
    y,
    width: contentW,
    height: tableTopY - y,
    borderColor: rgb(0, 0, 0),
    borderWidth: 1.5,
  });

  // Kotak Syarat & Ketentuan Penawaran (menyatu di bawah tabel)
  const meta = payload.penawaranMeta || {};
  const ppnDesc =
    ppnRate === 0
      ? 'Harga Non-PPN (0%)'
      : ppnRate === 11
      ? 'Termasuk PPN 12% x DPP Nilai Lain 11/12 (Efektif 11%)'
      : 'Termasuk PPN 12%';

  const terms = [
    ['Keterangan Pajak (PPN)', ppnDesc],
    ['Syarat penyerahan barang', meta.syaratPenyerahan || '-'],
    ['Waktu pengiriman barang', meta.waktuPengiriman || '-'],
    ['Masa berlaku penawaran', meta.offerValidity || '-'],
    ['Pembayaran', meta.pembayaran || '-'],
  ];
  const termsH = terms.length * 13 + 12;
  page.drawRectangle({
    x: marginX,
    y: y - termsH,
    width: contentW,
    height: termsH,
    borderColor: rgb(0, 0, 0),
    borderWidth: 1.5,
  });
  terms.forEach(([k, v], idx) => {
    const ty = y - 13 - idx * 13;
    page.drawText(k, { x: marginX + 8, y: ty, size: 8.8, font: fBold });
    page.drawText(`: ${sanitizeWinAnsi(v)}`, { x: marginX + 155, y: ty, size: 8.8, font: fBold });
  });
  y -= termsH;

  // Kotak Tanda Tangan Direktur (menyatu di bawah kotak syarat)
  const sigBoxH = 118;
  page.drawRectangle({
    x: marginX,
    y: y - sigBoxH,
    width: contentW,
    height: sigBoxH,
    borderColor: rgb(0, 0, 0),
    borderWidth: 1.5,
  });

  const sigCenterX = marginX + 78;
  drawTextAligned(page, 'Hormat Kami', {
    x: sigCenterX - 60,
    y: y - 16,
    width: 120,
    size: 9.5,
    font: fBold,
    align: 'center',
  });
  drawSignatureImages(page, sigCenterX, y - 78, 56, sigImg, stampImg);

  drawTextAligned(page, `( ${sanitizeWinAnsi(branding.directorName || 'M. SOLEH')} )`, {
    x: sigCenterX - 75,
    y: y - 92,
    width: 150,
    size: 9.5,
    font: fBold,
    align: 'center',
  });
  drawTextAligned(page, 'Direktur', {
    x: sigCenterX - 60,
    y: y - 105,
    width: 120,
    size: 9,
    font: fBold,
    align: 'center',
  });
}

/**
 * Entrypoint utama generator PDF terpadu (dipakai bersama oleh Web & Bot Telegram).
 */
export async function generateUnifiedPdfBytes(
  payload: UnifiedDocumentPayload
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const branding = await resolveCompanyBrandingAssets(payload.company);

  if (payload.docType === 'surat_jalan') {
    await renderSuratJalanPdf(pdf, payload, branding);
  } else if (payload.docType === 'penawaran') {
    await renderPenawaranPdf(pdf, payload, branding);
  } else {
    await renderInvoicePdf(pdf, payload, branding);
  }

  return pdf.save();
}

/**
 * Muat dokumen dari Supabase berdasarkan ID tabel `documents` (angka) atau `transaction_documents` (UUID),
 * lalu kembalikan UnifiedDocumentPayload siap cetak.
 */
export async function loadUnifiedPayloadById(
  idOrUuid: string
): Promise<UnifiedDocumentPayload | null> {
  const sb = getServerSupabase();
  const cleanId = idOrUuid.trim();
  const isNumeric = /^\d+$/.test(cleanId);

  if (isNumeric) {
    const { data: doc } = await sb
      .from('documents')
      .select('*, clients(*)')
      .eq('id', Number(cleanId))
      .maybeSingle();

    if (!doc) return null;

    const { data: itemsData } = await sb
      .from('document_items')
      .select('*')
      .eq('document_id', doc.id)
      .order('id', { ascending: true });

    const docType: UnifiedDocType =
      doc.tipe_dokumen === 'Surat Jalan'
        ? 'surat_jalan'
        : doc.tipe_dokumen === 'Surat Penawaran'
        ? 'penawaran'
        : 'invoice';

    const meta = doc.metadata || {};
    const clientObj = Array.isArray(doc.clients) ? doc.clients[0] : doc.clients;

    return {
      docType,
      docNumber: doc.nomor_internal || '-',
      docDate: doc.tanggal_dokumen,
      poNumber: doc.po_number || null,
      poDate: doc.po_date || null,
      client: {
        name: clientObj?.nama_perusahaan || 'Klien',
        address: clientObj?.alamat_lengkap || '-',
        npwp: clientObj?.npwp || '',
      },
      items: (itemsData || []).map((it: any) => ({
        description: it.nama_barang_jasa || '',
        qty: Number(it.qty) || 1,
        unit: it.satuan || 'Pcs',
        unitPrice: Number(it.harga_satuan) || 0,
        itemDiscount: Number(it.diskon_item) || 0,
        notes: it.keterangan || '',
      })),
      ppnRate: doc.ppn_rate != null ? Number(doc.ppn_rate) : 11,
      salesDiscount: Number(meta.salesDiscount) || 0,
      downPaymentOrDeduction: Number(meta.downPaymentOrDeduction) || 0,
      subtotal:
        docType === 'invoice'
          ? (Number(doc.dpp_amount) || 0) + (Number(meta.salesDiscount) || 0)
          : Number(doc.dpp_amount) || 0,
      dppNilaiLain: meta.dppNilaiLain != null ? Number(meta.dppNilaiLain) : undefined,
      ppnAmount: Number(doc.ppn_amount) || 0,
      grandTotal: Number(doc.grand_total) || 0,
      terbilang: terbilangRupiah(Number(doc.grand_total) || 0),
      penawaranMeta: {
        lampiran: meta.lampiran,
        hal: meta.hal,
        syaratPenyerahan: meta.syaratPenyerahan,
        waktuPengiriman: meta.waktuPengiriman,
        offerValidity: meta.offerValidity,
        pembayaran: meta.pembayaran,
      },
      suratJalanMeta: {
        penerima: clientObj?.nama_perusahaan || '',
      },
    };
  }

  // Coba cari di transaction_documents (UUID dari Bot Telegram)
  const { data: txDoc } = await sb
    .from('transaction_documents')
    .select('*')
    .eq('id', cleanId)
    .maybeSingle();

  if (!txDoc) return null;

  if (txDoc.web_document_id) {
    const linked = await loadUnifiedPayloadById(String(txDoc.web_document_id));
    if (linked) return linked;
  }

  let clientAddress = '-';
  let clientNpwp = txDoc.client_npwp || '';
  if (txDoc.client_id) {
    const { data: cl } = await sb
      .from('clients')
      .select('alamat_lengkap, npwp')
      .eq('id', txDoc.client_id)
      .maybeSingle();
    if (cl) {
      clientAddress = cl.alamat_lengkap || '-';
      clientNpwp = cl.npwp || clientNpwp;
    }
  }

  const rawItems = Array.isArray(txDoc.items) ? txDoc.items : [];
  return {
    docType: txDoc.doc_type as UnifiedDocType,
    docNumber: txDoc.doc_number,
    docDate: txDoc.doc_date,
    client: {
      name: txDoc.client_name,
      address: clientAddress,
      npwp: clientNpwp,
    },
    items: rawItems.map((it: any) => ({
      description: it.description || it.nama || '',
      qty: Number(it.qty) || 1,
      unit: it.unit || it.satuan || 'Pcs',
      unitPrice: Number(it.unitPrice ?? it.harga) || 0,
      notes: it.notes || it.keterangan || '',
    })),
    ppnRate: Number(txDoc.ppn_amount) > 0 ? 11 : 0,
    salesDiscount: Number(txDoc.sales_discount) || 0,
    subtotal: Number(txDoc.subtotal) || 0,
    dppNilaiLain: Number(txDoc.dpp_nilai_lain) || 0,
    ppnAmount: Number(txDoc.ppn_amount) || 0,
    grandTotal: Number(txDoc.grand_total) || 0,
    terbilang: terbilangRupiah(Number(txDoc.grand_total) || 0),
  };
}
