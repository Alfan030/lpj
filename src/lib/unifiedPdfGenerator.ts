/**
 * Unified Official A4 Fixed-Height PDF Generator (Web + Bot Telegram)
 * - 1 Halaman Penuh Kertas HVS A4 (595.28 x 841.89 pt)
 * - Tinggi tabel FIXED HEIGHT (tidak pernah memendek walau hanya 1 item)
 * - Format persis 3 dokumen resmi PT. Lontar Pratama Jaya:
 *   1) Faktur Penjualan (Invoice)
 *   2) Surat Penawaran
 *   3) Surat Jalan (3 kolom: No | Qty | Nama Barang, 14 baris penuh)
 */

import { promises as fs } from 'fs';
import path from 'path';
import { PDFDocument, PDFImage, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase-admin';
import { DEFAULT_COMPANY_SETTINGS } from '@/store/useStore';
import { calculateInvoice } from '@/lib/invoiceCalculator';
import { terbilangRupiah } from '@/lib/terbilang';
import { toSmartTitleCase, formatItemDescription, splitAddressForUnderline } from '@/lib/docNumbering';

export interface OfficialCompanyInfo {
  companyName?: string;
  address?: string;
  phone?: string;
  email?: string;
  directorName?: string;
  bankName?: string;
  bankAccountHolder?: string;
  bankAccountNumber?: string;
  letterheadUrl?: string;
  signatureUrl?: string;
  stampUrl?: string;
}

export interface OfficialLineItem {
  qty: number;
  unit?: string;
  description: string;
  unitPrice: number;
}

export interface OfficialDocPayload {
  docType: 'invoice' | 'penawaran' | 'surat_jalan';
  docNumber: string;
  docDateText: string; // contoh: "09 November 2026"
  clientName: string;
  clientAddress?: string;
  poNumber?: string;
  poDateText?: string;
  items: OfficialLineItem[];
  subtotal: number;
  ppnAmount: number;
  discount?: number;
  grandTotal: number;
  terbilang?: string;
  // Khusus Surat Penawaran
  sphModel?: 'model_1' | 'model_2';
  permintaanNo?: string;
  permintaanDateText?: string;
  permintaanBagian?: string;
  deliveryTerms?: string;
  deliveryTime?: string;
  paymentTerms?: string;
  validityTerms?: string;
  taxExcludeNote?: string;
  company?: OfficialCompanyInfo;
}

const A4_W = 595.28;
const A4_H = 841.89;
const M = 34; // margin ~12mm
const CW = A4_W - M * 2; // 527.28 pt

// Kertas 3-ply continuous form landscape 240x140mm untuk Surat Jalan
const SJ_W = 680.31;
const SJ_H = 396.85;
const SJ_M = 22;
const SJ_CW = SJ_W - SJ_M * 2;

const NAVY = rgb(0.11, 0.23, 0.45);
const INK = rgb(0.06, 0.09, 0.14);
const MUTED = rgb(0.3, 0.35, 0.42);
const HEADER_BG = rgb(0.84, 0.9, 0.96);
const LINE = rgb(0.15, 0.18, 0.22);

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

function sanitizeWinAnsi(input: unknown): string {
  return String(input ?? '')
    .replace(/×/g, 'x')
    .replace(/[–—]/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '')
    .trim();
}

const fmtNum2 = (n: number) =>
  Math.round(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function drawCurrencyCell(
  page: PDFPage,
  leftX: number,
  rightX: number,
  y: number,
  amount: number,
  font: any,
  size = 8.2,
  isDash = false
) {
  page.drawText('Rp.', { x: leftX + 5, y, size, font, color: INK });
  const valStr = isDash ? '-' : fmtNum2(amount);
  page.drawText(valStr, {
    x: rightX - 5 - font.widthOfTextAtSize(valStr, size),
    y,
    size,
    font,
    color: INK,
  });
}

function wrapTextLines(text: string, font: any, size: number, maxWidth: number, maxLines = 2): string[] {
  const words = sanitizeWinAnsi(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['-'];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function drawUnderlinedAddress(
  page: PDFPage,
  text: string,
  x: number,
  topY: number,
  lineStep: number,
  font: any,
  size: number,
  maxWidth: number
) {
  const { streetLines, cityAndAboveLine } = splitAddressForUnderline(text || '-');
  let cursorY = topY;
  for (const sLine of streetLines) {
    const wrapped = wrapTextLines(sLine, font, size, maxWidth, 2);
    wrapped.forEach((ln) => {
      page.drawText(ln, { x, y: cursorY, size, font, color: INK });
      cursorY -= lineStep;
    });
  }
  const cityLines = wrapTextLines(cityAndAboveLine || '-', font, size, maxWidth, 2);
  let lastY = cursorY;
  let lastLine = '-';
  cityLines.forEach((ln, idx) => {
    const y = cursorY - idx * lineStep;
    page.drawText(ln, { x, y, size, font, color: INK });
    lastY = y;
    lastLine = ln;
  });
  const lastW = Math.max(20, font.widthOfTextAtSize(lastLine, size));
  page.drawLine({
    start: { x, y: lastY - 2.5 },
    end: { x: x + lastW, y: lastY - 2.5 },
    thickness: 0.6,
    color: LINE,
  });
}

async function fetchImageBytesSafe(source?: string | null): Promise<Uint8Array | null> {
  const url = (source || '').trim();
  if (!url) return null;
  try {
    if (url.startsWith('data:image/')) {
      const b64 = url.split(',')[1];
      return b64 ? Uint8Array.from(Buffer.from(b64, 'base64')) : null;
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (!res.ok) return null;
        return new Uint8Array(await res.arrayBuffer());
      } finally {
        clearTimeout(timer);
      }
    }
    const cleanRel = url.replace(/^\/+/, '').split('?')[0];
    const localPath = path.join(process.cwd(), 'public', cleanRel);
    const buf = await fs.readFile(localPath);
    return buf.byteLength > 0 ? new Uint8Array(buf) : null;
  } catch {
    return null;
  }
}

async function tryEmbedImage(pdf: PDFDocument, url?: string): Promise<PDFImage | null> {
  const bytes = await fetchImageBytesSafe(url);
  if (!bytes || bytes.byteLength === 0) return null;
  try {
    try {
      return await pdf.embedPng(bytes);
    } catch {
      return await pdf.embedJpg(bytes);
    }
  } catch {
    return null;
  }
}

function drawKopSurat(
  page: PDFPage,
  logo: PDFImage | null,
  co: OfficialCompanyInfo,
  fontBold: any,
  fontReg: any,
  compactLeft = false
) {
  const topY = A4_H - 26;
  let drawW = 66;
  let drawH = 66;
  const isWideBanner = logo ? logo.width / Math.max(1, logo.height) >= 2.6 : false;

  if (logo && isWideBanner && !compactLeft) {
    const ratio = logo.width / Math.max(1, logo.height);
    drawW = CW;
    drawH = Math.min(72, Math.round(CW / ratio));
    page.drawImage(logo, { x: M, y: topY - drawH + 4, width: drawW, height: drawH });
    page.drawLine({
      start: { x: M, y: topY - drawH - 2 },
      end: { x: A4_W - M, y: topY - drawH - 2 },
      thickness: 2,
      color: INK,
    });
    return;
  }

  if (logo) {
    const ratio = logo.width / Math.max(1, logo.height);
    if (ratio > 1.2) {
      drawH = 62;
      drawW = Math.min(130, Math.round(drawH * ratio));
      drawH = Math.round(drawW / ratio);
    } else {
      drawH = 66;
      drawW = Math.min(90, Math.round(drawH * ratio));
    }
    page.drawImage(logo, { x: M, y: topY - drawH + 4, width: drawW, height: drawH });
  }

  const xText = logo ? M + drawW + 14 : M;
  const availW = Math.max(180, A4_W - M - xText);
  const name = sanitizeWinAnsi(co.companyName || 'PT. LONTAR PRATAMA JAYA').toUpperCase();
  const addr = sanitizeWinAnsi(co.address || 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya');
  const phone = sanitizeWinAnsi(co.phone || 'Telp. 085101423118 - 081333236454');
  const email = sanitizeWinAnsi(co.email || 'E-mail : lontarpratamajaya@gmail.com');

  let nameSize = compactLeft ? 14.5 : 22;
  while (nameSize > 13 && fontBold.widthOfTextAtSize(name, nameSize) > availW) {
    nameSize -= 0.5;
  }

  page.drawText(name, { x: xText, y: topY - 14, size: nameSize, font: fontBold, color: NAVY });
  page.drawText(addr, { x: xText, y: topY - 29, size: 9.8, font: fontReg, color: NAVY });
  page.drawText(phone.startsWith('Telp') ? phone : `Telp. ${phone}`, { x: xText, y: topY - 41, size: 9.8, font: fontReg, color: NAVY });
  page.drawText(email.startsWith('E-mail') ? email : `E-mail : ${email}`, { x: xText, y: topY - 53, size: 9.8, font: fontReg, color: NAVY });

  if (!compactLeft) {
    page.drawLine({ start: { x: M, y: topY - 64 }, end: { x: A4_W - M, y: topY - 64 }, thickness: 2, color: INK });
  }
}

export async function generateOfficialA4Pdf(payload: OfficialDocPayload): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const isSj = payload.docType === 'surat_jalan';
  const page = pdf.addPage(isSj ? [SJ_W, SJ_H] : [A4_W, A4_H]);
  const fontReg = await pdf.embedFont(StandardFonts.TimesRoman);
  const fontBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const fontItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const fontBoldItalic = await pdf.embedFont(StandardFonts.TimesRomanBoldItalic);

  const co = payload.company || {};
  const [logo, sign, stamp] = await Promise.all([
    tryEmbedImage(pdf, co.letterheadUrl || '/logo-lontar.png'),
    tryEmbedImage(pdf, co.signatureUrl),
    tryEmbedImage(pdf, co.stampUrl),
  ]);

  if (payload.docType === 'invoice') {
    drawInvoiceLayout(page, payload, co, logo, sign, stamp, { fontReg, fontBold, fontItalic, fontBoldItalic });
  } else if (payload.docType === 'penawaran') {
    drawPenawaranLayout(page, payload, co, logo, sign, stamp, { fontReg, fontBold, fontItalic, fontBoldItalic });
  } else {
    drawSuratJalanLayout(page, payload, co, logo, sign, stamp, { fontReg, fontBold, fontItalic });
  }

  return pdf.save();
}

// ============================================================================
// 1. FAKTUR PENJUALAN / INVOICE (Fixed 1 Halaman A4)
// ============================================================================
function drawInvoiceLayout(
  page: PDFPage,
  d: OfficialDocPayload,
  co: OfficialCompanyInfo,
  logo: PDFImage | null,
  sign: PDFImage | null,
  stamp: PDFImage | null,
  f: any
) {
  drawKopSurat(page, logo, co, f.fontBold, f.fontReg, false);

  page.drawText(`No : ${sanitizeWinAnsi(d.docNumber)}`, { x: M, y: 734, size: 9.5, font: f.fontReg, color: INK });
  const dateStr = `Surabaya, ${sanitizeWinAnsi(d.docDateText)}`;
  page.drawText(dateStr, { x: A4_W - M - f.fontReg.widthOfTextAtSize(dateStr, 9.5), y: 734, size: 9.5, font: f.fontReg, color: INK });

  const title = 'FAKTUR PENJUALAN';
  const tw = f.fontBold.widthOfTextAtSize(title, 12.5);
  const tx = (A4_W - tw) / 2;
  page.drawText(title, { x: tx, y: 714, size: 12.5, font: f.fontBold, color: INK });
  page.drawLine({ start: { x: tx, y: 711 }, end: { x: tx + tw, y: 711 }, thickness: 1, color: INK });

  page.drawText('Quote To :', { x: M, y: 690, size: 9, font: f.fontReg, color: INK });
  page.drawText(sanitizeWinAnsi(toSmartTitleCase(d.clientName)).toUpperCase(), { x: M, y: 677, size: 9.5, font: f.fontBold, color: INK });
  drawUnderlinedAddress(page, d.clientAddress || '-', M, 664, 11, f.fontReg, 8.5, 290);

  const poX = 365;
  const poColonX = poX + 42;
  page.drawText('Purchase Order', { x: poX, y: 690, size: 9, font: f.fontBold, color: INK });
  page.drawText('No', { x: poX, y: 677, size: 8.5, font: f.fontReg, color: INK });
  page.drawText(':', { x: poColonX, y: 677, size: 8.5, font: f.fontReg, color: INK });
  page.drawText(sanitizeWinAnsi(d.poNumber || '-'), { x: poColonX + 7, y: 677, size: 8.5, font: f.fontReg, color: INK });
  page.drawText('Tanggal', { x: poX, y: 664, size: 8.5, font: f.fontReg, color: INK });
  page.drawText(':', { x: poColonX, y: 664, size: 8.5, font: f.fontReg, color: INK });
  page.drawText(sanitizeWinAnsi(d.poDateText || '-'), { x: poColonX + 7, y: 664, size: 8.5, font: f.fontReg, color: INK });

  const tblTop = 640;
  const hdr1H = 22;
  const hdr2H = 14;
  const bodyBottom = 325;
  const colX = [M, M + 26, M + 56, M + 90, M + 350, M + 438, A4_W - M];

  page.drawRectangle({ x: M, y: tblTop - hdr1H - hdr2H, width: CW, height: hdr1H + hdr2H, color: HEADER_BG });
  page.drawRectangle({ x: M, y: bodyBottom, width: CW, height: tblTop - bodyBottom, borderColor: LINE, borderWidth: 1 });
  page.drawLine({ start: { x: M, y: tblTop - hdr1H }, end: { x: A4_W - M, y: tblTop - hdr1H }, thickness: 0.8, color: LINE });
  page.drawLine({ start: { x: M, y: tblTop - hdr1H - hdr2H }, end: { x: A4_W - M, y: tblTop - hdr1H - hdr2H }, thickness: 1, color: LINE });

  for (let i = 1; i < colX.length - 1; i++) {
    const startY = i === 2 ? tblTop - hdr1H - hdr2H : tblTop;
    page.drawLine({ start: { x: colX[i], y: startY }, end: { x: colX[i], y: bodyBottom }, thickness: 0.7, color: LINE });
  }

  page.drawText('NO', { x: colX[0] + 6, y: tblTop - 14, size: 8.5, font: f.fontBold });
  page.drawText('QTY', { x: colX[1] + 20, y: tblTop - 14, size: 8.5, font: f.fontBold });
  page.drawText('URAIAN', { x: colX[3] + 105, y: tblTop - 14, size: 8.5, font: f.fontBold });
  page.drawText('HARGA SATUAN', { x: colX[4] + 10, y: tblTop - 14, size: 8, font: f.fontBold });
  page.drawText('TOTAL HARGA', { x: colX[5] + 14, y: tblTop - 14, size: 8, font: f.fontBold });

  const subLabels = ['1', '2', '3', '4', '5'];
  const subCenters = [colX[0] + 11, colX[1] + 29, colX[3] + 128, colX[4] + 42, colX[5] + 42];
  subLabels.forEach((lbl, idx) => {
    page.drawText(lbl, { x: subCenters[idx], y: tblTop - hdr1H - 10, size: 7.5, font: f.fontReg });
  });

  let rowY = tblTop - hdr1H - hdr2H - 16;
  const rowStep = d.items.length > 14 ? 14 : 18;
  d.items.forEach((it, idx) => {
    if (rowY < bodyBottom + 8) return;
    const total = it.qty * it.unitPrice;
    page.drawText(String(idx + 1), { x: colX[0] + 9, y: rowY, size: 8.5, font: f.fontReg });
    page.drawText(String(it.qty), { x: colX[1] + 8, y: rowY, size: 8.5, font: f.fontReg });
    page.drawText(sanitizeWinAnsi(String(it.unit || 'PCS').trim().toUpperCase()), { x: colX[2] + 6, y: rowY, size: 8.5, font: f.fontReg });
    page.drawText(sanitizeWinAnsi(formatItemDescription(it.description)).slice(0, 50), { x: colX[3] + 6, y: rowY, size: 8.5, font: f.fontReg });
    drawCurrencyCell(page, colX[4], colX[5], rowY, it.unitPrice, f.fontReg, 8);
    drawCurrencyCell(page, colX[5], colX[6], rowY, total, f.fontReg, 8);
    rowY -= rowStep;
  });

  const sumBottom = 257;
  page.drawRectangle({ x: M, y: sumBottom, width: CW, height: bodyBottom - sumBottom, borderColor: LINE, borderWidth: 1 });
  page.drawLine({ start: { x: colX[4], y: bodyBottom }, end: { x: colX[4], y: sumBottom }, thickness: 0.8, color: LINE });
  page.drawLine({ start: { x: colX[5], y: bodyBottom }, end: { x: colX[5], y: sumBottom }, thickness: 0.8, color: LINE });

  page.drawText('TERBILANG :', { x: M + 8, y: bodyBottom - 18, size: 8.5, font: f.fontItalic, color: INK });
  page.drawText(sanitizeWinAnsi(d.terbilang || 'Nol Rupiah'), { x: M + 8, y: bodyBottom - 36, size: 8.5, font: f.fontBoldItalic, color: INK });

  const sumRows: [string, number, boolean, boolean][] = [
    ['Sub - Total', d.subtotal, false, false],
    ['PPN 11%', d.ppnAmount, false, false],
    ['Discount', d.discount || 0, false, !d.discount],
    ['Total', d.grandTotal, true, false],
  ];
  sumRows.forEach(([lbl, val, bold, isDash], idx) => {
    const yRow = bodyBottom - 17 * (idx + 1);
    if (idx > 0) {
      page.drawLine({ start: { x: colX[4], y: yRow + 17 }, end: { x: A4_W - M, y: yRow + 17 }, thickness: 0.6, color: LINE });
    }
    const useFont = bold ? f.fontBold : f.fontItalic;
    page.drawText(lbl, { x: colX[4] + 6, y: yRow + 4, size: 8.5, font: useFont });
    drawCurrencyCell(page, colX[5], colX[6], yRow + 4, val, useFont, 8.2, isDash);
  });

  const boxBottom = 40;
  page.drawRectangle({ x: M, y: boxBottom, width: CW, height: sumBottom - boxBottom, borderColor: LINE, borderWidth: 1 });
  page.drawText('Pembayaran ditransfer ke Rekening :', { x: M + 28, y: 238, size: 8.5, font: f.fontReg });
  const bankLblX = M + 68;
  const bankColonX = bankLblX + 62;
  page.drawText(sanitizeWinAnsi(co.bankName || 'BCA'), { x: M + 28, y: 223, size: 9, font: f.fontBoldItalic });
  page.drawText('Atas Nama', { x: bankLblX, y: 223, size: 8.5, font: f.fontReg });
  page.drawText(':', { x: bankColonX, y: 223, size: 8.5, font: f.fontReg });
  page.drawText(sanitizeWinAnsi(co.bankAccountHolder || 'PT LONTAR PRATAMA JAYA'), { x: bankColonX + 7, y: 223, size: 8.5, font: f.fontReg });
  page.drawText('No Rekening', { x: bankLblX, y: 209, size: 8.5, font: f.fontReg });
  page.drawText(':', { x: bankColonX, y: 209, size: 8.5, font: f.fontReg });
  page.drawText(sanitizeWinAnsi(co.bankAccountNumber || '4540308492'), { x: bankColonX + 7, y: 209, size: 8.5, font: f.fontReg });
  // Garis horizontal penuh di bawah baris No Rekening
  page.drawLine({ start: { x: M, y: 196 }, end: { x: A4_W - M, y: 196 }, thickness: 0.8, color: LINE });

  page.drawText('Hormat Kami', { x: M + 42, y: 168, size: 9, font: f.fontReg });
  if (stamp) page.drawImage(stamp, { x: M + 22, y: 95, width: 68, height: 68, opacity: 0.85 });
  if (sign) page.drawImage(sign, { x: M + 32, y: 98, width: 92, height: 52 });
  const dirName = `(  ${sanitizeWinAnsi(co.directorName || 'M. SOLEH')}  )`;
  page.drawText(dirName, { x: M + 36, y: 80, size: 9, font: f.fontBold });
  page.drawLine({ start: { x: M + 36, y: 77 }, end: { x: M + 114, y: 77 }, thickness: 0.7, color: INK });
  page.drawText('President Director', { x: M + 38, y: 66, size: 8.5, font: f.fontReg });
}

// ============================================================================
// 2. SURAT PENAWARAN (Fixed 1 Halaman A4)
// ============================================================================
function drawPenawaranLayout(
  page: PDFPage,
  d: OfficialDocPayload,
  co: OfficialCompanyInfo,
  logo: PDFImage | null,
  sign: PDFImage | null,
  stamp: PDFImage | null,
  f: any
) {
  const isModel2 = d.sphModel === 'model_2';
  drawKopSurat(page, logo, co, f.fontBold, f.fontReg, false);

  page.drawText(sanitizeWinAnsi(isModel2 ? `No : ${d.docNumber}` : d.docNumber), {
    x: M,
    y: 734,
    size: 9,
    font: f.fontReg,
  });
  const dateStr = `Surabaya, ${sanitizeWinAnsi(d.docDateText)}`;
  page.drawText(dateStr, { x: A4_W - M - f.fontReg.widthOfTextAtSize(dateStr, 9), y: 734, size: 9, font: f.fontReg });

  const title = 'SURAT PENAWARAN';
  const tw = f.fontBold.widthOfTextAtSize(title, 12.5);
  const tx = (A4_W - tw) / 2;
  page.drawText(title, { x: tx, y: 714, size: 12.5, font: f.fontBold });
  page.drawLine({ start: { x: tx, y: 711 }, end: { x: tx + tw, y: 711 }, thickness: 1, color: INK });

  page.drawText('Quote To :', { x: M, y: 690, size: 9, font: f.fontReg });
  page.drawText(sanitizeWinAnsi(toSmartTitleCase(d.clientName)).toUpperCase(), { x: M, y: 677, size: 9.5, font: f.fontBold });
  drawUnderlinedAddress(page, d.clientAddress || '-', M, 664, 11, f.fontReg, 8.5, isModel2 ? 255 : 320);

  if (isModel2) {
    const rx = A4_W - M - 210;
    const colonRx = rx + 52;
    page.drawText('Permintaan', { x: rx, y: 690, size: 9.5, font: f.fontBold });
    const reqRows: [string, string][] = [
      ['No.', d.permintaanNo || '-'],
      ['Tanggal', d.permintaanDateText || '-'],
      ['Bagian', d.permintaanBagian || '-'],
    ];
    reqRows.forEach(([lbl, val], idx) => {
      const ry = 676 - idx * 12;
      page.drawText(lbl, { x: rx, y: ry, size: 8.5, font: f.fontReg });
      page.drawText(':', { x: colonRx, y: ry, size: 8.5, font: f.fontReg });
      page.drawText(sanitizeWinAnsi(val), { x: colonRx + 8, y: ry, size: 8.5, font: f.fontReg });
    });
  }

  page.drawText(
    isModel2
      ? 'Dengan ini kami memberikan penawaran sebagai berikut :'
      : 'Dengan ini kami memberikan penawaran harga atas barang sebagai berikut :',
    { x: M, y: 638, size: 8.8, font: f.fontReg }
  );

  const tblTop = 628;
  const hdrH = 22;
  const bodyBottom = 330;
  const colX = [M, M + 26, M + 56, M + 90, M + 350, M + 438, A4_W - M];

  page.drawRectangle({ x: M, y: tblTop - hdrH, width: CW, height: hdrH, color: HEADER_BG });
  page.drawRectangle({ x: M, y: bodyBottom, width: CW, height: tblTop - bodyBottom, borderColor: LINE, borderWidth: 1 });
  page.drawLine({ start: { x: M, y: tblTop - hdrH }, end: { x: A4_W - M, y: tblTop - hdrH }, thickness: 1, color: LINE });
  for (let i = 1; i < colX.length - 1; i++) {
    const startY = i === 2 ? tblTop - hdrH : tblTop;
    page.drawLine({ start: { x: colX[i], y: startY }, end: { x: colX[i], y: bodyBottom }, thickness: 0.7, color: LINE });
  }

  page.drawText('NO.', { x: colX[0] + 5, y: tblTop - 14, size: 8.5, font: f.fontBold });
  page.drawText('QTY', { x: colX[1] + 20, y: tblTop - 14, size: 8.5, font: f.fontBold });
  page.drawText('URAIAN', { x: colX[3] + 105, y: tblTop - 14, size: 8.5, font: f.fontBold });
  page.drawText('HARGA SATUAN', { x: colX[4] + 10, y: tblTop - 14, size: 8, font: f.fontBold });
  page.drawText('TOTAL HARGA', { x: colX[5] + 14, y: tblTop - 14, size: 8, font: f.fontBold });

  let rowY = tblTop - hdrH - 16;
  const rowStep = d.items.length > 14 ? 14 : 18;
  d.items.forEach((it, idx) => {
    if (rowY < bodyBottom + 8) return;
    const total = it.qty * it.unitPrice;
    page.drawText(String(idx + 1), { x: colX[0] + 9, y: rowY, size: 8.5, font: f.fontReg });
    page.drawText(String(it.qty), { x: colX[1] + 8, y: rowY, size: 8.5, font: f.fontReg });
    page.drawText(sanitizeWinAnsi(String(it.unit || 'PCS').trim().toUpperCase()), { x: colX[2] + 6, y: rowY, size: 8.5, font: f.fontReg });
    page.drawText(sanitizeWinAnsi(formatItemDescription(it.description)).slice(0, 50), { x: colX[3] + 6, y: rowY, size: 8.5, font: f.fontReg });
    drawCurrencyCell(page, colX[4], colX[5], rowY, it.unitPrice, f.fontReg, 8);
    drawCurrencyCell(page, colX[5], colX[6], rowY, total, f.fontReg, 8);
    rowY -= rowStep;
  });

  const subY = bodyBottom - 20;
  page.drawRectangle({ x: M, y: subY, width: CW, height: 20, borderColor: LINE, borderWidth: 1 });
  page.drawLine({ start: { x: colX[5], y: bodyBottom }, end: { x: colX[5], y: subY }, thickness: 0.8, color: LINE });

  if (isModel2) {
    const totalLabel = 'Total';
    const totalLabelW = f.fontBold.widthOfTextAtSize(totalLabel, 9.5);
    const totalCenterX = M + (colX[5] - M - totalLabelW) / 2;
    page.drawText(totalLabel, { x: totalCenterX, y: subY + 6, size: 9.5, font: f.fontBold });
    // Garis ganda di bawah baris Total
    page.drawLine({ start: { x: M, y: subY + 2 }, end: { x: A4_W - M, y: subY + 2 }, thickness: 0.7, color: LINE });
    page.drawLine({ start: { x: M, y: subY }, end: { x: A4_W - M, y: subY }, thickness: 0.7, color: LINE });
    drawCurrencyCell(page, colX[5], colX[6], subY + 6, d.subtotal, f.fontBoldItalic, 8.5);
  } else {
    page.drawText('Sub Total', { x: colX[3] + 135, y: subY + 6, size: 9, font: f.fontBoldItalic });
    drawCurrencyCell(page, colX[5], colX[6], subY + 6, d.subtotal, f.fontBold, 8.5);
  }

  const boxBottom = 40;
  page.drawRectangle({ x: M, y: boxBottom, width: CW, height: subY - boxBottom, borderColor: LINE, borderWidth: 1 });
  const terms: [string, string][] = isModel2
    ? [
        ['Harga belum termasuk', d.taxExcludeNote || 'PPN 11%'],
        ['Franco', d.deliveryTerms || 'Surabaya'],
        ['Time', d.deliveryTime || '1 - 4 Minggu'],
        ['Pembayaran', d.paymentTerms || '30 hari'],
        ['Offer Validity', d.validityTerms || '2 Minggu'],
      ]
    : [
        ['Syarat Pengiriman', d.deliveryTerms || 'Harga franco Surabaya'],
        ['Waktu Pengiriman', d.deliveryTime || '1-2 Minggu'],
        ['Pembayaran', d.paymentTerms || '30 Hr'],
        ['Batas Penawaran', d.validityTerms || '2 Minggu'],
        ['Exclude', d.taxExcludeNote || 'PPN 11%'],
      ];
  let ty = subY - 18;
  const maxLabelW = Math.max(...terms.map(([k]) => f.fontReg.widthOfTextAtSize(k, 8.5)));
  const colonX = M + 8 + maxLabelW + 14;
  terms.forEach(([k, v]) => {
    page.drawText(k, { x: M + 8, y: ty, size: 8.5, font: f.fontReg });
    page.drawText(':', { x: colonX, y: ty, size: 8.5, font: f.fontReg });
    page.drawText(sanitizeWinAnsi(v), { x: colonX + 8, y: ty, size: 8.5, font: f.fontReg });
    ty -= 14;
  });
  page.drawLine({ start: { x: M, y: ty + 4 }, end: { x: A4_W - M, y: ty + 4 }, thickness: 0.7, color: LINE });

  if (isModel2) {
    page.drawText('Direktur', { x: M + 48, y: ty - 22, size: 9.5, font: f.fontBold });
    if (stamp) page.drawImage(stamp, { x: M + 20, y: ty - 98, width: 70, height: 70, opacity: 0.85 });
    if (sign) page.drawImage(sign, { x: M + 32, y: ty - 95, width: 92, height: 52 });
    page.drawText(`( ${sanitizeWinAnsi(co.directorName || 'M. SOLEH')} )`, { x: M + 40, y: ty - 114, size: 9, font: f.fontBold });
  } else {
    page.drawText('Hormat Kami', { x: M + 42, y: ty - 22, size: 9, font: f.fontReg });
    if (stamp) page.drawImage(stamp, { x: M + 20, y: ty - 98, width: 70, height: 70, opacity: 0.85 });
    if (sign) page.drawImage(sign, { x: M + 32, y: ty - 95, width: 92, height: 52 });
    page.drawText(`( ${sanitizeWinAnsi(co.directorName || 'M. SOLEH')} )`, { x: M + 40, y: ty - 114, size: 9, font: f.fontBold });
    page.drawText('Pimpinan', { x: M + 52, y: ty - 127, size: 8.5, font: f.fontReg });
  }
}

// ============================================================================
// 3. SURAT JALAN (Landscape 3-Ply 240x140mm = 680.31x396.85pt, Margin 22pt, 3 Kolom, 9 Baris)
// ============================================================================
function drawSuratJalanLayout(
  page: PDFPage,
  d: OfficialDocPayload,
  co: OfficialCompanyInfo,
  logo: PDFImage | null,
  sign: PDFImage | null,
  stamp: PDFImage | null,
  f: any
) {
  const topY = SJ_H - SJ_M; // 374.85
  const xText = logo ? SJ_M + 54 : SJ_M;
  if (logo) {
    page.drawImage(logo, { x: SJ_M, y: topY - 46, width: 48, height: 48 });
  }
  const name = sanitizeWinAnsi(co.companyName || 'PT. LONTAR PRATAMA JAYA').toUpperCase();
  const addr = sanitizeWinAnsi(co.address || 'Jl. Candi Lontar Tengah XII / 22 Blok 43-J Surabaya');
  const phone = sanitizeWinAnsi(co.phone || '085101423118 - 081333236454');
  const email = sanitizeWinAnsi(co.email || 'lontarpratamajaya@gmail.com');

  page.drawText(name, { x: xText, y: topY - 11, size: 15, font: f.fontBold, color: NAVY });
  page.drawText(addr, { x: xText, y: topY - 23, size: 8.8, font: f.fontReg, color: NAVY });
  page.drawText(phone.startsWith('Telp') ? phone : `Telp. ${phone}`, { x: xText, y: topY - 33, size: 8.8, font: f.fontReg, color: NAVY });
  page.drawText(email.startsWith('E-mail') ? email : `E-mail : ${email}`, { x: xText, y: topY - 39, size: 8.2, font: f.fontReg, color: NAVY });

  // Kanan Atas: SURAT JALAN (+3pt = 15.5pt Bold) + Order Purchase (titik dua sejajar vertikal)
  const rx = 430;
  const sjColonX = rx + 42;
  const sjTitle = 'SURAT JALAN';
  const sjTitleW = f.fontBold.widthOfTextAtSize(sjTitle, 15.5);
  page.drawText(sjTitle, { x: rx + 20, y: topY - 12, size: 15.5, font: f.fontBold, color: INK });
  page.drawLine({ start: { x: rx + 20, y: topY - 15 }, end: { x: rx + 20 + sjTitleW, y: topY - 15 }, thickness: 1.1, color: INK });

  page.drawText('No', { x: rx, y: topY - 28, size: 8.5, font: f.fontReg });
  page.drawText(':', { x: sjColonX, y: topY - 28, size: 8.5, font: f.fontReg });
  page.drawText(sanitizeWinAnsi(d.docNumber), { x: sjColonX + 7, y: topY - 28, size: 8.5, font: f.fontReg });

  page.drawText('Tanggal', { x: rx, y: topY - 39, size: 8.5, font: f.fontReg });
  page.drawText(':', { x: sjColonX, y: topY - 39, size: 8.5, font: f.fontReg });
  page.drawText(sanitizeWinAnsi(d.docDateText), { x: sjColonX + 7, y: topY - 39, size: 8.5, font: f.fontReg });

  page.drawText('Order Purchase', { x: rx, y: topY - 55, size: 9, font: f.fontBold });
  page.drawText('No', { x: rx, y: topY - 66, size: 8.5, font: f.fontReg });
  page.drawText(':', { x: sjColonX, y: topY - 66, size: 8.5, font: f.fontReg });
  page.drawText(sanitizeWinAnsi(d.poNumber || '-'), { x: sjColonX + 7, y: topY - 66, size: 8.5, font: f.fontReg });

  page.drawText('Tanggal', { x: rx, y: topY - 77, size: 8.5, font: f.fontReg });
  page.drawText(':', { x: sjColonX, y: topY - 77, size: 8.5, font: f.fontReg });
  page.drawText(sanitizeWinAnsi(d.poDateText || '-'), { x: sjColonX + 7, y: topY - 77, size: 8.5, font: f.fontReg });

  // Kiri: Kepada Yth. + garis alamat mengikuti panjang huruf terakhir
  page.drawText('Kepada Yth.', { x: SJ_M, y: topY - 52, size: 8.5, font: f.fontBold });
  const sjClientName = sanitizeWinAnsi(toSmartTitleCase(d.clientName)).toUpperCase();
  page.drawText(sjClientName, { x: SJ_M, y: topY - 63, size: 9, font: f.fontBold });
  drawUnderlinedAddress(page, d.clientAddress || '-', SJ_M, topY - 75, 10, f.fontReg, 8.2, 340);

  page.drawText('Bersama ini kami kirimkan sejumlah barang berikut ini :', { x: SJ_M, y: topY - 93, size: 8.2, font: f.fontReg });

  // Tabel 3 Kolom FIXED HEIGHT (9 baris penuh untuk landscape 240x140mm)
  const tblTop = topY - 99; // ~275.85
  const hdrH = 18;
  const totalRows = Math.max(9, d.items.length);
  const bodyH = 166; // fixed height -> tblBottom ~91.85
  const rowH = bodyH / totalRows;
  const tblBottom = tblTop - hdrH - bodyH;
  const colX = [SJ_M, SJ_M + 36, SJ_M + 122, SJ_W - SJ_M];

  page.drawRectangle({ x: SJ_M, y: tblTop - hdrH, width: SJ_CW, height: hdrH, color: HEADER_BG });
  page.drawRectangle({ x: SJ_M, y: tblBottom, width: SJ_CW, height: hdrH + bodyH, borderColor: LINE, borderWidth: 1 });
  page.drawLine({ start: { x: SJ_M, y: tblTop - hdrH }, end: { x: SJ_W - SJ_M, y: tblTop - hdrH }, thickness: 1, color: LINE });
  page.drawLine({ start: { x: colX[1], y: tblTop }, end: { x: colX[1], y: tblBottom }, thickness: 0.8, color: LINE });
  page.drawLine({ start: { x: colX[2], y: tblTop }, end: { x: colX[2], y: tblBottom }, thickness: 0.8, color: LINE });

  page.drawText('No', { x: colX[0] + 11, y: tblTop - 12.5, size: 8.5, font: f.fontBold });
  page.drawText('Qty', { x: colX[1] + 34, y: tblTop - 12.5, size: 8.5, font: f.fontBold });
  page.drawText('Nama Barang', { x: colX[2] + 215, y: tblTop - 12.5, size: 8.5, font: f.fontBold });

  for (let r = 0; r < totalRows; r++) {
    const yLine = tblTop - hdrH - rowH * (r + 1);
    page.drawLine({ start: { x: SJ_M, y: yLine }, end: { x: SJ_W - SJ_M, y: yLine }, thickness: 0.5, color: LINE });
    const it = d.items[r];
    if (it) {
      const ty = yLine + rowH / 2 - 2.8;
      page.drawText(String(r + 1), { x: colX[0] + 13, y: ty, size: 8.3, font: f.fontReg });
      page.drawText(`${it.qty} ${sanitizeWinAnsi(String(it.unit || 'PCS').trim().toUpperCase())}`, { x: colX[1] + 10, y: ty, size: 8.3, font: f.fontReg });
      page.drawText(sanitizeWinAnsi(formatItemDescription(it.description)).slice(0, 88), { x: colX[2] + 10, y: ty, size: 8.3, font: f.fontReg });
    }
  }

  // Footer Tanda Tangan: Hormat Kami (kiri) & Penerima (kanan)
  const sigY = tblBottom - 14;
  page.drawText('Hormat Kami', { x: SJ_M + 52, y: sigY, size: 8.5, font: f.fontReg });
  page.drawText('Penerima', { x: SJ_W - SJ_M - 112, y: sigY, size: 8.5, font: f.fontReg });
  if (stamp) page.drawImage(stamp, { x: SJ_M + 34, y: SJ_M + 4, width: 44, height: 44, opacity: 0.85 });
  if (sign) page.drawImage(sign, { x: SJ_M + 42, y: SJ_M + 6, width: 72, height: 38 });
  page.drawLine({ start: { x: SJ_M + 34, y: SJ_M + 2 }, end: { x: SJ_M + 130, y: SJ_M + 2 }, thickness: 0.7, color: INK });
  page.drawLine({ start: { x: SJ_W - SJ_M - 140, y: SJ_M + 2 }, end: { x: SJ_W - SJ_M - 44, y: SJ_M + 2 }, thickness: 0.7, color: INK });
}

// ============================================================================
// ADAPTER KOMPATIBILITAS UNTUK /api/documents/[id]/pdf & PREVIEW BOT TELEGRAM
// ============================================================================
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
    sphModel?: 'model_1' | 'model_2';
    permintaanNo?: string;
    permintaanDate?: string;
    permintaanBagian?: string;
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

function bytesToDataUri(bytes?: Uint8Array | null): string | null {
  if (!bytes || bytes.byteLength === 0) return null;
  const isPng = bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50;
  const isJpg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8;
  const mime = isPng ? 'image/png' : isJpg ? 'image/jpeg' : null;
  if (!mime) return null;
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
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

  // Gunakan letterhead_url terbaru dari company_settings (atau storage), fallback ke logo resmi
  const letterheadUrl =
    overrides?.letterheadUrl ||
    dbSettings?.letterhead_url ||
    storageKopUrl ||
    '/logo-lontar.png';
  const signatureUrl = overrides?.signatureUrl || dbSettings?.signature_url || storageTtdUrl || '';
  const stampUrl = overrides?.stampUrl || dbSettings?.stamp_url || storageStampUrl || '';

  const [kopBytes, logoBytes, sigBytes, stampBytes] = await Promise.all([
    fetchImageBytesSafe(letterheadUrl),
    fetchImageBytesSafe('/logo-lontar.png'),
    fetchImageBytesSafe(signatureUrl),
    fetchImageBytesSafe(stampUrl),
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
    letterheadDataUri: bytesToDataUri(kopBytes),
    logoDataUri: bytesToDataUri(logoBytes),
    signatureDataUri: bytesToDataUri(sigBytes),
    stampDataUri: bytesToDataUri(stampBytes),
  };
}

/**
 * Konversi UnifiedDocumentPayload menjadi OfficialDocPayload siap diserahkan ke `generateOfficialA4Pdf()`.
 */
export async function toOfficialDocPayload(
  payload: UnifiedDocumentPayload
): Promise<OfficialDocPayload> {
  const branding = await resolveCompanyBrandingAssets(payload.company);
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

  const grandTotal = payload.grandTotal ?? calc.grandTotal;
  const totalDiscount =
    (payload.salesDiscount ?? calc.salesDiscount) +
    (payload.downPaymentOrDeduction ?? calc.downPaymentOrDeduction);

  return {
    docType: payload.docType,
    docNumber: payload.docNumber,
    docDateText: formatDateIndo(payload.docDate),
    clientName: toSmartTitleCase(payload.client.name),
    clientAddress: payload.client.address ? toSmartTitleCase(payload.client.address) : '-',
    poNumber: payload.poNumber || undefined,
    poDateText: payload.poDate ? formatDateIndo(payload.poDate) : undefined,
    items: payload.items.map((it) => ({
      qty: it.qty,
      unit: String(it.unit || 'PCS').trim().toUpperCase() || 'PCS',
      description: formatItemDescription(it.description),
      unitPrice: it.unitPrice,
    })),
    subtotal: payload.subtotal ?? calc.subtotal,
    ppnAmount: payload.ppnAmount ?? calc.ppnAmount,
    discount: totalDiscount,
    grandTotal,
    terbilang: payload.terbilang || calc.terbilang || terbilangRupiah(grandTotal),
    sphModel: payload.penawaranMeta?.sphModel || 'model_1',
    permintaanNo: payload.penawaranMeta?.permintaanNo || undefined,
    permintaanDateText: payload.penawaranMeta?.permintaanDate
      ? formatDateIndo(payload.penawaranMeta.permintaanDate)
      : undefined,
    permintaanBagian: payload.penawaranMeta?.permintaanBagian || undefined,
    deliveryTerms: payload.penawaranMeta?.syaratPenyerahan,
    deliveryTime: payload.penawaranMeta?.waktuPengiriman,
    paymentTerms: payload.penawaranMeta?.pembayaran,
    validityTerms: payload.penawaranMeta?.offerValidity,
    taxExcludeNote: ppnRate > 0 ? `PPN ${ppnRate}%` : 'Non-PPN (0%)',
    company: {
      companyName: branding.companyName,
      address: branding.address,
      phone: branding.phone,
      email: branding.email,
      directorName: branding.directorName,
      bankName: branding.bankName,
      bankAccountHolder: branding.bankAccountHolder,
      bankAccountNumber: branding.bankAccountNumber,
      letterheadUrl: branding.letterheadUrl,
      signatureUrl: branding.signatureUrl,
      stampUrl: branding.stampUrl,
    },
  };
}

/**
 * Menghasilkan PDF resmi 1 halaman penuh A4 via `generateOfficialA4Pdf()`.
 */
export async function generateUnifiedPdfBytes(
  payload: UnifiedDocumentPayload
): Promise<Uint8Array> {
  const officialPayload = await toOfficialDocPayload(payload);
  return generateOfficialA4Pdf(officialPayload);
}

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
        sphModel: meta.sphModel === 'model_2' ? 'model_2' : 'model_1',
        permintaanNo: meta.permintaanNo,
        permintaanDate: meta.permintaanDate,
        permintaanBagian: meta.permintaanBagian,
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
  const firstMeta = rawItems[0] || {};
  const docMeta = (txDoc.doc_meta && typeof txDoc.doc_meta === 'object' ? txDoc.doc_meta : firstMeta._docMeta) || {};
  const resolvedSphModel =
    txDoc.sph_model === 'model_2' || docMeta.sphModel === 'model_2' || firstMeta._sphModel === 'model_2'
      ? 'model_2'
      : 'model_1';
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
    penawaranMeta:
      txDoc.doc_type === 'penawaran'
        ? {
            sphModel: resolvedSphModel,
            permintaanNo: docMeta.permintaanNo,
            permintaanDate: docMeta.permintaanDate,
            permintaanBagian: docMeta.permintaanBagian,
            syaratPenyerahan: docMeta.syaratPenyerahan,
            waktuPengiriman: docMeta.waktuPengiriman,
            offerValidity: docMeta.offerValidity,
            pembayaran: docMeta.pembayaran,
          }
        : undefined,
  };
}
